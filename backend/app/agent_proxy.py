"""
Proxy service and FastAPI router integrating StockPicker with the external
agent-router multi-agent conversational service (default http://localhost:8001).
"""

from __future__ import annotations

import logging
import os
import re
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.crud import (
    build_engine2_insider_and_congress_payload,
    get_core_equity_report_by_id,
    get_core_equity_report_by_ticker,
    get_options_whale_report_by_ticker,
    get_retail_report_by_ticker,
    get_smart_money_report_by_ticker,
    get_synthesis_report_by_ticker,
)
from app.database import get_db
from app.ticker_extractor import TICKER_ALIASES

logger = logging.getLogger(__name__)

DEFAULT_AGENT_ROUTER_URL = "http://localhost:8001"
HEALTH_TIMEOUT_SECONDS = 5.0
SESSION_TIMEOUT_SECONDS = 10.0
CHAT_TIMEOUT_SECONDS = 120.0

VALID_CONTEXT_SECTIONS: tuple[str, ...] = (
    "synthesis",
    "core",
    "smart_money",
    "retail",
    "options",
    "valuation_news",
)

router = APIRouter(prefix="/api/agent", tags=["Research Agent"])


def get_agent_router_url() -> str:
    """Return configured agent-router base URL without trailing slash."""
    return os.getenv("AGENT_ROUTER_URL", DEFAULT_AGENT_ROUTER_URL).strip().rstrip("/")


def normalize_ticker(ticker: str) -> str:
    """Resolve aliases and normalize a ticker symbol to uppercase."""
    raw = re.sub(r"[^A-Za-z0-9.\-]", "", ticker.strip().upper())
    return TICKER_ALIASES.get(raw, raw)


def build_session_id(ticker: str) -> str:
    """Build deterministic resumable session ID for a ticker."""
    return f"stockpicker-{normalize_ticker(ticker)}"


def _format_currency(val: float | int | None) -> str:
    if val is None:
        return "N/A"
    abs_val = abs(val)
    sign = "-" if val < 0 else ""
    if abs_val >= 1e12:
        return f"{sign}${abs_val / 1e12:.2f}T"
    if abs_val >= 1e9:
        return f"{sign}${abs_val / 1e9:.2f}B"
    if abs_val >= 1e6:
        return f"{sign}${abs_val / 1e6:.2f}M"
    if abs_val >= 1e3:
        return f"{sign}${abs_val / 1e3:.1f}k"
    return f"{sign}${abs_val:,.2f}"


def _format_price(val: float | None) -> str:
    if val is None:
        return "N/A"
    return f"${val:.2f}"


async def build_ticker_context(
    db: AsyncSession,
    ticker: str,
    sections: list[str],
    date: str | None = None,
) -> tuple[str, list[str]]:
    """
    Assemble compact structured Markdown context for a ticker from SQLite,
    including only the requested sections that have available data.
    """
    ticker_sym = normalize_ticker(ticker)
    requested: list[str] = []
    for s in sections:
        if s in VALID_CONTEXT_SECTIONS and s not in requested:
            requested.append(s)

    if not requested:
        return "", []

    retail_rep = await get_retail_report_by_ticker(db, ticker_sym, date)
    smart_money_rep = await get_smart_money_report_by_ticker(db, ticker_sym, date)
    synthesis_rec = await get_synthesis_report_by_ticker(db, ticker_sym, date)
    options_rep = await get_options_whale_report_by_ticker(db, ticker_sym, date)

    core_intel_id = (
        (retail_rep and retail_rep.core_intel_id)
        or (smart_money_rep and smart_money_rep.core_intel_id)
        or (synthesis_rec and synthesis_rec.core_intel_id)
        or (options_rep and options_rep.core_intel_id)
    )
    core_intel = None
    if core_intel_id:
        core_intel = await get_core_equity_report_by_id(db, core_intel_id)
    if not core_intel:
        core_intel = await get_core_equity_report_by_ticker(db, ticker_sym, date)

    company_name = (
        (core_intel and core_intel.company_name)
        or (smart_money_rep and smart_money_rep.company_name)
        or ticker_sym
    )
    sector = (
        (core_intel and core_intel.sector)
        or (smart_money_rep and smart_money_rep.sector)
        or "General"
    )
    industry = (
        (core_intel and core_intel.industry)
        or (smart_money_rep and smart_money_rep.industry)
        or "General"
    )
    current_price = (
        (core_intel and core_intel.current_price)
        or (retail_rep and retail_rep.current_price)
        or (smart_money_rep and smart_money_rep.current_price)
    )
    target_price = (
        (core_intel and core_intel.target_price)
        or (retail_rep and retail_rep.target_price)
        or (smart_money_rep and smart_money_rep.target_price)
    )
    raw_metrics: dict[str, Any] = (
        (core_intel and core_intel.raw_metrics)
        or (retail_rep and retail_rep.raw_metrics)
        or (smart_money_rep and smart_money_rep.raw_metrics)
        or {}
    )
    raw_news: list[dict[str, Any]] = (
        (core_intel and core_intel.raw_news)
        or (retail_rep and retail_rep.raw_news)
        or []
    )
    report_dt = (
        (core_intel and core_intel.date)
        or (retail_rep and retail_rep.date)
        or (smart_money_rep and smart_money_rep.date)
        or (synthesis_rec and synthesis_rec.date)
        or (options_rep and options_rep.date)
    )
    snapshot_date = date or (report_dt.strftime("%Y-%m-%d") if report_dt else "Latest")

    upside_str = "N/A"
    if current_price and target_price and current_price > 0:
        upside = ((target_price - current_price) / current_price) * 100.0
        upside_str = f"{upside:+.1f}%"

    header_lines = [
        f"You are assisting a user researching ${ticker_sym} ({company_name}) inside the Antigravity StockPicker dashboard.",
        f"Sector: {sector} | Industry: {industry}",
        f"Snapshot Date: {snapshot_date} (note: if the user asks for newer developments, use web search to verify live information beyond this snapshot).",
        f"Live Price: {_format_price(current_price)} | Wall Street Target: {_format_price(target_price)} | Implied Upside: {upside_str}",
        "",
        "Selected StockPicker Intelligence Context:",
    ]

    blocks: list[str] = []
    included: list[str] = []

    for section in requested:
        if section == "synthesis":
            if synthesis_rec:
                lines = [
                    "### Synthesis & Market Archetype",
                    f"- Archetype: {synthesis_rec.archetype}",
                    f"- Recommended Action: {synthesis_rec.recommended_action}",
                    f"- Timing Edge Score: {synthesis_rec.timing_edge_score:.0f}/100",
                    f"- Retail Awareness Level: {synthesis_rec.retail_awareness_level}",
                ]
                if synthesis_rec.synthesis_diagnosis:
                    lines.append(f"- Diagnosis: {synthesis_rec.synthesis_diagnosis}")
                blocks.append("\n".join(lines))
                included.append("synthesis")

        elif section == "core":
            ground_truth_status = (
                (core_intel and core_intel.ground_truth_status)
                or (retail_rep and retail_rep.ground_truth_status)
                or (smart_money_rep and smart_money_rep.ground_truth_status)
            )
            filings_news = (
                (core_intel and core_intel.ground_truth_filings_news)
                or (retail_rep and retail_rep.ground_truth_filings_news)
                or (smart_money_rep and smart_money_rep.ground_truth_filings_news)
            )
            events = (
                (core_intel and core_intel.events_happenings)
                or (retail_rep and retail_rep.events_happenings)
                or (smart_money_rep and smart_money_rep.events_happenings)
            )
            risk_score = (
                (core_intel and core_intel.risk_score)
                or (retail_rep and retail_rep.reconciliation_risk_score)
                or (smart_money_rep and smart_money_rep.risk_score)
            )
            risk_analysis = (
                (core_intel and core_intel.risk_analysis)
                or (retail_rep and retail_rep.reconciliation_analysis)
            )
            insight = (
                (core_intel and core_intel.actionable_insight)
                or (retail_rep and retail_rep.reconciliation_actionable_insight)
                or (smart_money_rep and smart_money_rep.actionable_thesis)
            )
            if any([ground_truth_status, filings_news, events, risk_score, risk_analysis, insight]):
                lines = ["### Core Fundamentals & SEC Ground Truth"]
                if ground_truth_status:
                    lines.append(f"- Fundamental Ground Truth: {ground_truth_status}")
                if filings_news:
                    lines.append(f"- SEC Filings & News Summary: {filings_news}")
                if events:
                    lines.append(f"- Key Events & Catalysts: {events}")
                if risk_score:
                    lines.append(f"- Risk Score: {risk_score}")
                if risk_analysis:
                    lines.append(f"- Risk Analysis: {risk_analysis}")
                if insight:
                    lines.append(f"- Actionable Insight: {insight}")
                blocks.append("\n".join(lines))
                included.append("core")

        elif section == "smart_money":
            e2_payload = await build_engine2_insider_and_congress_payload(
                db,
                ticker_sym,
                date_str=date,
                smart_money_rep=smart_money_rep,
                synthesis_rec=synthesis_rec,
            )
            inflow_ledger = e2_payload.get("inflow_ledger") or []
            outflow_ledger = e2_payload.get("outflow_ledger") or []
            has_sm = bool(smart_money_rep or inflow_ledger or outflow_ledger)
            if has_sm:
                lines = ["### Institutional, Insider (Form 4) & Congressional Flow"]
                if e2_payload.get("smart_money_verdict"):
                    lines.append(f"- Smart Money Verdict: {e2_payload['smart_money_verdict']}")
                if smart_money_rep:
                    lines.append(
                        f"- Conviction: {smart_money_rep.conviction_tier} (Score: {smart_money_rep.conviction_score:.1f})"
                    )
                    if smart_money_rep.catalyst_horizon:
                        lines.append(f"- Catalyst Horizon: {smart_money_rep.catalyst_horizon}")
                    if smart_money_rep.political_catalyst_analysis:
                        lines.append(
                            f"- Political Catalyst Analysis: {smart_money_rep.political_catalyst_analysis}"
                        )
                    if smart_money_rep.corporate_catalyst_analysis:
                        lines.append(
                            f"- Corporate Catalyst Analysis: {smart_money_rep.corporate_catalyst_analysis}"
                        )
                    if smart_money_rep.actionable_thesis:
                        lines.append(f"- Smart Money Swing Thesis: {smart_money_rep.actionable_thesis}")
                total_buy = e2_payload.get("total_buy_volume") or 0
                total_sell = e2_payload.get("total_sell_volume") or 0
                if total_buy > 0 or inflow_ledger:
                    lines.append(
                        f"- Disclosed Inflows ({len(inflow_ledger)}): Total Buy Volume {_format_currency(total_buy)} | Buyers: {e2_payload.get('top_buyer_summary') or 'N/A'}"
                    )
                    for entry in inflow_ledger[:10]:
                        lines.append(
                            f"  * [{entry.get('date', '-')}] {entry.get('type', 'Insider')} | {entry.get('name', 'Unknown')} ({entry.get('role', '-')}) | Price: {entry.get('price', '-')} | Amount: {entry.get('amount', '-')}"
                        )
                if total_sell > 0 or outflow_ledger:
                    lines.append(
                        f"- Disclosed Outflows ({len(outflow_ledger)}): Total Sell Volume {_format_currency(total_sell)} | Sellers: {e2_payload.get('top_seller_summary') or 'N/A'}"
                    )
                    for entry in outflow_ledger[:10]:
                        lines.append(
                            f"  * [{entry.get('date', '-')}] {entry.get('type', 'Insider')} | {entry.get('seller', 'Unknown')} ({entry.get('role', '-')}) | Price: {entry.get('price', '-')} | Value: {entry.get('value', '-')}"
                        )
                blocks.append("\n".join(lines))
                included.append("smart_money")

        elif section == "retail":
            if retail_rep:
                lines = [
                    "### Retail Momentum & Reddit Sentiment",
                    f"- Retail Rank: #{retail_rep.rank}" if retail_rep.rank else "- Retail Rank: Unranked",
                    f"- Reddit Mentions: {retail_rep.mention_count}",
                    f"- Community Sentiment: {retail_rep.community_sentiment or 'N/A'}",
                ]
                if retail_rep.community_hype:
                    lines.append(f"- Narrative / Hype: {retail_rep.community_hype}")
                if retail_rep.recommendation:
                    lines.append(f"- Retail Engine Recommendation: {retail_rep.recommendation}")
                if retail_rep.recommendation_rationale:
                    lines.append(f"- Recommendation Rationale: {retail_rep.recommendation_rationale}")
                blocks.append("\n".join(lines))
                included.append("retail")

        elif section == "options":
            if options_rep:
                lines = [
                    "### Institutional Whale Options Radar",
                    f"- Whale Score: {options_rep.whale_score:.1f}/100",
                    f"- Sentiment Bias: {options_rep.sentiment_bias or 'Neutral'}",
                    f"- Unusual Volume/OI Multiplier: {options_rep.unusual_oi_multiplier:.2f}x",
                    f"- Put/Call Ratio: {options_rep.put_call_ratio:.2f}",
                    f"- Net Bullish Premium: {_format_currency(options_rep.net_bullish_premium)}",
                ]
                if options_rep.top_strike_summary:
                    lines.append(f"- Top Strike Summary: {options_rep.top_strike_summary}")
                contracts = options_rep.unusual_contracts or []
                if contracts:
                    lines.append(f"- Top Flagged Contracts ({len(contracts)} total, showing up to 5):")
                    for c in contracts[:5]:
                        lines.append(
                            f"  * {c.get('type')} ${c.get('strike')} exp {c.get('expiration')} ({c.get('dte')}d DTE) | Vol {c.get('volume')} vs OI {c.get('open_interest')} ({c.get('ratio', 0):.1f}x) | Prem {_format_currency(c.get('premium'))}"
                        )
                blocks.append("\n".join(lines))
                included.append("options")

        elif section == "valuation_news":
            if raw_metrics or raw_news:
                lines = ["### Valuation Ratios & Recent News"]
                if raw_metrics:
                    pe = raw_metrics.get("pe_ratio")
                    fpe = raw_metrics.get("forward_pe")
                    mcap = raw_metrics.get("market_cap")
                    low52 = raw_metrics.get("fifty_two_week_low")
                    high52 = raw_metrics.get("fifty_two_week_high")
                    rec_key = raw_metrics.get("recommendation_key")
                    lines.append(
                        f"- Trailing P/E: {f'{pe:.2f}' if isinstance(pe, (int, float)) else 'N/A'} | "
                        f"Forward P/E: {f'{fpe:.2f}' if isinstance(fpe, (int, float)) else 'N/A'} | "
                        f"Market Cap: {_format_currency(mcap) if isinstance(mcap, (int, float)) else 'N/A'}"
                    )
                    lines.append(
                        f"- 52-Week Range: {_format_price(low52)} - {_format_price(high52)} | "
                        f"Analyst Consensus: {rec_key or 'N/A'}"
                    )
                if raw_news:
                    lines.append("- Recent Headlines:")
                    for item in raw_news[:5]:
                        title = item.get("title")
                        pub = item.get("publisher") or "News"
                        if title:
                            lines.append(f"  * [{pub}] {title}")
                blocks.append("\n".join(lines))
                included.append("valuation_news")

    if not blocks:
        return "", []

    full_context = "\n".join(header_lines) + "\n\n" + "\n\n".join(blocks)
    return full_context, included


class AgentChatRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=20)
    message: str = Field(..., min_length=1)
    context_sections: list[str] = Field(default_factory=lambda: list(VALID_CONTEXT_SECTIONS))
    date: str | None = None
    include_context: bool = True


class AgentChatResponse(BaseModel):
    response: str
    session_id: str
    agent_used: str | None = None
    context_injected: bool
    sections_included: list[str]


class AgentSessionMessage(BaseModel):
    role: str
    content: str
    created_at: str | None = None


class AgentSessionHistoryResponse(BaseModel):
    session_id: str
    ticker: str
    messages: list[AgentSessionMessage]
    available: bool
    error: str | None = None


@router.get("/health")
async def agent_health():
    """Check connectivity to the external agent-router service."""
    base_url = get_agent_router_url()
    try:
        async with httpx.AsyncClient(timeout=HEALTH_TIMEOUT_SECONDS) as client:
            resp = await client.get(f"{base_url}/health")
            if resp.status_code == 200:
                return {"available": True, "url": base_url}
            return {
                "available": False,
                "url": base_url,
                "error": f"Upstream health check returned HTTP {resp.status_code}",
            }
    except Exception as exc:
        return {
            "available": False,
            "url": base_url,
            "error": str(exc),
        }


@router.get("/sessions/{ticker}", response_model=AgentSessionHistoryResponse)
async def get_agent_session_history(ticker: str):
    """Fetch resumable chat history for a ticker and strip injected context wrappers."""
    ticker_sym = normalize_ticker(ticker)
    session_id = build_session_id(ticker_sym)
    base_url = get_agent_router_url()

    try:
        async with httpx.AsyncClient(timeout=SESSION_TIMEOUT_SECONDS) as client:
            resp = await client.get(f"{base_url}/chat/sessions/{session_id}")
            if resp.status_code == 404:
                return AgentSessionHistoryResponse(
                    session_id=session_id,
                    ticker=ticker_sym,
                    messages=[],
                    available=True,
                )
            if resp.status_code != 200:
                return AgentSessionHistoryResponse(
                    session_id=session_id,
                    ticker=ticker_sym,
                    messages=[],
                    available=False,
                    error=f"Upstream session history returned HTTP {resp.status_code}",
                )

            raw_messages = resp.json() or []
            cleaned: list[AgentSessionMessage] = [
                AgentSessionMessage(
                    role=m.get("role", "model"),
                    content=m.get("content", ""),
                    created_at=m.get("created_at"),
                )
                for m in raw_messages
            ]

            return AgentSessionHistoryResponse(
                session_id=session_id,
                ticker=ticker_sym,
                messages=cleaned,
                available=True,
            )
    except Exception as exc:
        logger.warning("Failed to fetch agent-router session history for %s: %s", session_id, exc)
        return AgentSessionHistoryResponse(
            session_id=session_id,
            ticker=ticker_sym,
            messages=[],
            available=False,
            error=str(exc),
        )


@router.delete("/sessions/{ticker}")
async def reset_agent_session(ticker: str):
    """Delete/reset the resumable chat session for a ticker in agent-router."""
    ticker_sym = normalize_ticker(ticker)
    session_id = build_session_id(ticker_sym)
    base_url = get_agent_router_url()

    try:
        async with httpx.AsyncClient(timeout=SESSION_TIMEOUT_SECONDS) as client:
            resp = await client.delete(f"{base_url}/chat/sessions/{session_id}")
            if resp.status_code not in (200, 204, 404):
                raise HTTPException(
                    status_code=502,
                    detail=f"Agent Router returned HTTP {resp.status_code} while resetting session.",
                )
            return {"status": "ok", "session_id": session_id}
    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail=f"Agent Router at {base_url} timed out while resetting session.",
        )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Unable to reach Agent Router at {base_url}: {exc}",
        )


@router.post("/chat", response_model=AgentChatResponse)
async def proxy_agent_chat(
    req: AgentChatRequest,
    db: AsyncSession = Depends(get_db),
):
    """Assemble selected ticker context (when requested) and forward chat turn to agent-router."""
    user_message = req.message.strip()
    if not user_message:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    ticker_sym = normalize_ticker(req.ticker)
    session_id = build_session_id(ticker_sym)
    base_url = get_agent_router_url()

    context_injected = False
    sections_included: list[str] = []
    outbound_payload: dict[str, Any] = {
        "message": user_message,
        "session_id": session_id,
    }

    if req.include_context and req.context_sections:
        context_text, sections_included = await build_ticker_context(
            db, ticker_sym, req.context_sections, date=req.date
        )
        if context_text:
            outbound_payload["context"] = context_text
            context_injected = True

    try:
        async with httpx.AsyncClient(timeout=CHAT_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{base_url}/chat",
                json=outbound_payload,
            )
            if resp.status_code != 200:
                detail = resp.text[:300] if resp.text else f"HTTP {resp.status_code}"
                raise HTTPException(
                    status_code=502,
                    detail=f"Agent Router error ({resp.status_code}): {detail}",
                )
            payload = resp.json()
            return AgentChatResponse(
                response=payload.get("response", ""),
                session_id=payload.get("session_id", session_id),
                agent_used=payload.get("agent_used"),
                context_injected=context_injected,
                sections_included=sections_included,
            )
    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail=f"Agent Router timed out after {int(CHAT_TIMEOUT_SECONDS)}s while researching ${ticker_sym}.",
        )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Agent Router at {base_url} is unreachable. Start the service and try again. ({exc})",
        )

