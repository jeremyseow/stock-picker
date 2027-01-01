import logging
from datetime import datetime, timezone

from app.database import AsyncSessionLocal
from app.retail_pipeline import run_retail_pipeline
from app.smart_money_pipeline import run_smart_money_pipeline
from app.options_pipeline import run_options_pipeline
from app.synthesis_engine import generate_cross_engine_synthesis
from app.core_intel_engine import research_core_equity_intel
from app.crud import (
    get_latest_core_equity_report,
    get_latest_synthesis_reports,
    get_new_watchlist_filings_since,
    get_open_positions,
    get_watchlist_summaries,
    get_watchlist_tickers,
)
from app.portfolio_engine import (
    ARCHETYPE_RISK_BRACKETS,
    MIN_CONVICTION_SCORE,
    QUALIFYING_ARCHETYPES,
)
from app.telegram_notifier import (
    send_cross_engine_briefing,
    send_watchlist_filings_alert,
)

logger = logging.getLogger(__name__)


async def refresh_watchlist_core_intel():
    """Keep CoreEquityReport fresh for watchlist tickers without altering discovery tables."""
    async with AsyncSessionLocal() as db:
        watchlist_syms = await get_watchlist_tickers(db)
        if not watchlist_syms:
            return
        logger.info(f"Refreshing Core Equity Intel for {len(watchlist_syms)} watchlist ticker(s): {watchlist_syms}")
        for sym in watchlist_syms:
            try:
                await research_core_equity_intel(sym, db=db)
            except Exception as exc:
                logger.warning(f"Watchlist Core Intel refresh failed for ${sym}: {exc}")


async def build_cross_engine_briefing_payload(
    db,
    run_started_at: datetime | None = None,
) -> tuple[list[dict], list[dict], list[dict]]:
    """Build (top_picks, watchlist_snapshot, new_watchlist_filings) for Telegram alerts."""
    latest_syn = await get_latest_synthesis_reports(db)
    candidates = [r for r in latest_syn if (r.archetype or "") != "The Retail Trap"]
    candidates.sort(
        key=lambda r: (
            float(r.timing_edge_score or 0.0),
            max(float(r.smart_money_conviction or 0.0), float(r.whale_options_score or 0.0)),
        ),
        reverse=True,
    )

    open_positions = await get_open_positions(db)
    open_tickers = {p.ticker.upper() for p in open_positions}

    picks: list[dict] = []
    for r in candidates[:5]:
        sym = r.ticker.upper()
        core = r.core_intel or await get_latest_core_equity_report(db, sym)
        score = float(r.timing_edge_score or 0.0)
        bracket_cfg = ARCHETYPE_RISK_BRACKETS.get(r.archetype or "", {})
        bracket_str = None
        if r.archetype in QUALIFYING_ARCHETYPES and bracket_cfg:
            bracket_str = (
                f"Stop -{bracket_cfg['stop_loss_pct']*100:.0f}% / "
                f"TP +{bracket_cfg['take_profit_pct']*100:.0f}% / "
                f"~{bracket_cfg['horizon_days']}d"
            )

        if sym in open_tickers:
            port_status = "Open Position"
        elif r.archetype in QUALIFYING_ARCHETYPES and score >= MIN_CONVICTION_SCORE:
            port_status = "✅ Eligible"
        else:
            port_status = "Watching"

        picks.append({
            "ticker": sym,
            "company_name": core.company_name if core else sym,
            "archetype": r.archetype,
            "timing_edge_score": score,
            "current_price": core.current_price if core else None,
            "target_price": core.target_price if core else None,
            "risk_score": core.risk_score if core else "Medium",
            "retail_rank": r.retail_rank,
            "retail_mentions": r.retail_mentions,
            "smart_money_rank": r.smart_money_rank,
            "smart_money_conviction": r.smart_money_conviction,
            "smart_money_flow": r.smart_money_flow,
            "whale_options_score": r.whale_options_score,
            "put_call_ratio": r.put_call_ratio,
            "portfolio_status": port_status,
            "portfolio_bracket": bracket_str,
            "reason": r.synthesis_diagnosis or (core.actionable_insight if core else ""),
        })

    new_filings: list[dict] = []
    if run_started_at is not None:
        new_filings = await get_new_watchlist_filings_since(db, run_started_at)

    new_counts: dict[str, int] = {}
    for f in new_filings:
        s = f["ticker"].upper()
        new_counts[s] = new_counts.get(s, 0) + 1

    watchlist_items = await get_watchlist_summaries(db)
    watchlist_snapshot = [
        {
            "ticker": w["ticker"],
            "current_price": w.get("current_price"),
            "risk_score": w.get("risk_score"),
            "new_filings_count": new_counts.get(w["ticker"].upper(), 0),
        }
        for w in watchlist_items
    ]
    return picks, watchlist_snapshot, new_filings


async def run_full_pipeline(limit: int = 5):
    """
    Executes the full end-to-end multi-engine market intelligence pipeline:
    1. Engine 1: Retail Momentum Scout (Reddit sentiment & overlays)
    2. Engine 2: Smart Money & Political Scout (Form 4 & Congressional disclosures)
    3. Engine 3: Institutional Whale Options Radar (unusual Volume/OI sweeps)
    4. Cross-Engine Synthesis Hub: 3-Way Triangulation Archetype matrix
    5. Watchlist Core Intel Refresh (Option A: unbiased monitoring, respects 6h cache)
    6. Telegram Notifications: Cross-Engine Daily Briefing + new Watchlist Filings alert
    """
    run_started_at = datetime.now(timezone.utc)
    logger.info("==================================================")
    logger.info("Starting Full Multi-Engine Market Intelligence Pipeline...")
    logger.info("==================================================")

    # 1. Run Engine 1: Retail Momentum
    logger.info("--- [1/6] Running Engine 1: Retail Momentum Scout ---")
    await run_retail_pipeline()

    # 2. Run Engine 2: Smart Money & Politics
    logger.info("--- [2/6] Running Engine 2: Smart Money Scout ---")
    await run_smart_money_pipeline(limit=limit)

    # 3. Run Engine 3: Whale Options Radar
    logger.info("--- [3/6] Running Engine 3: Institutional Whale Options Radar ---")
    await run_options_pipeline(limit=limit)

    # 4. Run Cross-Engine Synthesis
    logger.info("--- [4/6] Running Cross-Engine Triangulation Synthesis ---")
    async with AsyncSessionLocal() as db:
        await generate_cross_engine_synthesis(db)

    # 5. Refresh Watchlist Core Equity Intel (reuses 6h cache)
    logger.info("--- [5/6] Refreshing Watchlist Core Equity Intel ---")
    await refresh_watchlist_core_intel()

    # 6. Dispatch Cross-Engine Daily Briefing + new Watchlist Filings Alert
    logger.info("--- [6/6] Dispatching Telegram Alerts ---")
    try:
        async with AsyncSessionLocal() as db:
            picks, watchlist_snapshot, new_filings = await build_cross_engine_briefing_payload(
                db, run_started_at=run_started_at
            )
        await send_cross_engine_briefing(picks, watchlist_snapshot=watchlist_snapshot)
        if new_filings:
            await send_watchlist_filings_alert(new_filings)
    except Exception as exc:
        logger.warning(f"Telegram dispatch failed after pipeline completion: {exc}")

    logger.info("==================================================")
    logger.info("All pipelines and synthesis completed successfully!")
    logger.info("==================================================")
