"""On-demand single-ticker deep research lookup orchestrator.

Reuses the existing decoupled Core Equity Intel engine (respecting its 6-hour
cache), Form 4 BUY/SELL flow fetcher, and option-chain scanner WITHOUT
inserting into discovery leaderboards (`daily_tickers`, `smart_money_tickers`,
`options_whale_tickers`) or `synthesis_reports`.
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
from datetime import datetime, timezone, timedelta
from typing import Any

import yfinance as yf
from sqlalchemy.ext.asyncio import AsyncSession

from app.core_intel_engine import research_core_equity_intel
from app.crud import (
    get_congress_trades_by_ticker,
    get_latest_core_equity_report,
    save_insider_trades_raw,
)
from app.options_scraper import fetch_options_data_for_ticker
from app.smart_money_ingestor import fetch_form4_flows_for_tickers
from app.ticker_extractor import TICKER_ALIASES

logger = logging.getLogger(__name__)


def normalize_lookup_ticker(ticker: str) -> str:
    """Normalize raw user input into an uppercase equity symbol."""
    raw = re.sub(r"[^A-Za-z0-9.\-]", "", (ticker or "").strip().upper())
    return TICKER_ALIASES.get(raw, raw)


def validate_ticker_symbol(ticker: str) -> dict[str, Any] | None:
    """Verify a ticker has real market data via yfinance before invoking LLMs.

    Returns basic quote metadata if valid, or None if invalid/delisted.
    """
    sym = normalize_lookup_ticker(ticker)
    if not sym or len(sym) > 12:
        return None

    try:
        t = yf.Ticker(sym)
        last_price = getattr(t.fast_info, "last_price", None) or getattr(
            t.fast_info, "previous_close", None
        )
        if last_price is not None and not math.isnan(float(last_price)) and float(last_price) > 0:
            return {"ticker": sym, "price": float(last_price)}

        hist = t.history(period="5d")
        if hist is not None and not hist.empty:
            close_val = hist["Close"].iloc[-1]
            if close_val is not None and not math.isnan(float(close_val)) and float(close_val) > 0:
                return {"ticker": sym, "price": float(close_val)}

        return None
    except Exception as exc:
        logger.warning(f"Ticker validation failed for ${sym}: {exc}")
        return None


async def lookup_ticker(
    ticker: str,
    db: AsyncSession,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Run fault-isolated on-demand research for a single ticker.

    Raises ValueError if the symbol is empty/invalid or lacks valid market data.
    """
    sym = normalize_lookup_ticker(ticker)
    if not sym:
        raise ValueError("Ticker symbol is required.")

    # Check if a fresh CoreEquityReport already exists within 6 hours (for accurate cache flag)
    existing_before = await get_latest_core_equity_report(db, sym)
    core_intel_cached = False
    if existing_before and existing_before.date and not force_refresh:
        now_utc = datetime.now(timezone.utc)
        rec_date = (
            existing_before.date
            if existing_before.date.tzinfo
            else existing_before.date.replace(tzinfo=timezone.utc)
        )
        if now_utc - rec_date < timedelta(hours=6):
            core_intel_cached = True

    # Validate before invoking Gemini (unless already cached in DB)
    if not core_intel_cached:
        valid = await asyncio.to_thread(validate_ticker_symbol, sym)
        if not valid:
            raise ValueError(f"Ticker '${sym}' could not be validated or has no market data.")

    # Step 1: Core Equity Intel (reuses 6-hour cache when force_refresh=False)
    core_intel = await research_core_equity_intel(sym, db=db, force_refresh=force_refresh)

    # Step 2: Fetch Form 4 BUY/SELL flows & scan option chain in parallel (fault-isolated)
    form4_res, options_res = await asyncio.gather(
        asyncio.to_thread(fetch_form4_flows_for_tickers, [sym]),
        asyncio.to_thread(fetch_options_data_for_ticker, sym),
        return_exceptions=True,
    )

    form4_saved = 0
    if isinstance(form4_res, list) and form4_res:
        await save_insider_trades_raw(db, form4_res)
        form4_saved = len(form4_res)
    elif isinstance(form4_res, Exception):
        logger.warning(f"Form 4 lookup failed for ${sym}: {form4_res}")

    has_options_data = False
    options_summary: dict[str, Any] | None = None
    if isinstance(options_res, dict) and options_res.get("ticker"):
        has_options_data = True
        options_summary = {
            "put_call_ratio": options_res.get("put_call_ratio"),
            "total_call_volume": options_res.get("total_call_volume"),
            "total_put_volume": options_res.get("total_put_volume"),
            "unusual_oi_multiplier": options_res.get("unusual_oi_multiplier"),
            "top_strike_summary": options_res.get("top_strike_summary"),
        }
    elif isinstance(options_res, Exception):
        logger.warning(f"Options scan lookup failed for ${sym}: {options_res}")

    congress_rows = await get_congress_trades_by_ticker(db, sym)

    return {
        "status": "ok",
        "ticker": sym,
        "core_intel_cached": core_intel_cached,
        "core_intel_id": core_intel.get("id"),
        "company_name": core_intel.get("company_name") or sym,
        "current_price": core_intel.get("current_price"),
        "risk_score": core_intel.get("risk_score"),
        "form4_count_fetched": form4_saved,
        "has_form4": form4_saved > 0,
        "has_congress": len(congress_rows) > 0,
        "has_options_data": has_options_data,
        "options_summary": options_summary,
        "report_url": f"/report/{sym}",
    }

