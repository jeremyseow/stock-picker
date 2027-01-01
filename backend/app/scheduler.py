from apscheduler.schedulers.asyncio import AsyncIOScheduler
from zoneinfo import ZoneInfo
import logging
from pathlib import Path
from dotenv import load_dotenv

from app.pipeline import run_full_pipeline
from app.database import AsyncSessionLocal
from app.portfolio_engine import (
    execute_market_open_orders,
    evaluate_market_close_exits,
    get_portfolio_summary_metrics,
)
from app.crud import get_latest_portfolio_snapshot
from app.telegram_notifier import (
    send_portfolio_open_alert,
    send_portfolio_close_alert,
)

logger = logging.getLogger(__name__)

# Ensure apscheduler logs are captured
logging.getLogger("apscheduler").setLevel(logging.INFO)

TIMEZONE_SGT = ZoneInfo("Asia/Singapore")
TIMEZONE_ET = ZoneInfo("America/New_York")


async def daily_pipeline_job():
    """Daily execution of the full Multi-Engine intelligence pipeline."""
    logger.info("Starting scheduled daily Multi-Engine market intelligence pipeline...")
    try:
        await run_full_pipeline(limit=5)
        logger.info("Scheduled daily multi-engine pipeline completed successfully.")
    except Exception as e:
        logger.exception(f"Error running scheduled daily pipeline job: {e}")


async def market_open_execution_job():
    """Scheduled US Market Open (09:30 ET) order execution."""
    logger.info("Executing scheduled US Market Open paper portfolio orders...")
    try:
        async with AsyncSessionLocal() as session:
            res = await execute_market_open_orders(session)
            executed = res.get("executed") or []
            logger.info(f"Market open execution completed: {res.get('executed_count', 0)} orders executed.")
            if executed:
                summary = await get_portfolio_summary_metrics(session)
                await send_portfolio_open_alert(
                    executed=executed,
                    open_positions_count=summary.get("open_positions_count", 0),
                    max_positions=summary.get("max_positions", 10),
                    cash_balance=summary.get("cash_balance", 0.0),
                )
    except Exception as e:
        logger.exception(f"Error executing scheduled market open orders: {e}")


async def market_close_evaluation_job():
    """Scheduled US Market Close (16:00 ET) position evaluation & mark-to-market."""
    logger.info("Evaluating scheduled US Market Close paper portfolio exits and snapshots...")
    try:
        async with AsyncSessionLocal() as session:
            res = await evaluate_market_close_exits(session)
            closed_positions = res.get("closed_positions") or []
            logger.info(f"Market close evaluation completed: {res.get('closed_count', 0)} closed, {res.get('updated_count', 0)} updated.")
            summary = await get_portfolio_summary_metrics(session)
            latest_snap = await get_latest_portfolio_snapshot(session)
            await send_portfolio_close_alert(
                closed_positions=closed_positions,
                summary=summary,
                spy_return_pct=latest_snap.spy_return_pct if latest_snap else None,
            )
    except Exception as e:
        logger.exception(f"Error evaluating scheduled market close exits: {e}")


def setup_scheduler() -> AsyncIOScheduler:
    """Configures the AsyncIOScheduler with resilient misfire and timezone settings."""
    scheduler = AsyncIOScheduler(timezone=TIMEZONE_SGT)
    
    # 1. Run pipeline Monday-Friday at 08:30 ET (1 hour before US Market Open)
    logger.info("Setting up daily background scheduler Monday-Friday at 08:30 ET (America/New_York)")
    scheduler.add_job(
        daily_pipeline_job,
        'cron',
        day_of_week='mon-fri',
        hour=8,
        minute=30,
        timezone=TIMEZONE_ET,
        id="daily_market_intelligence_pipeline",
        name="Daily Multi-Engine Intelligence Pipeline",
        misfire_grace_time=3600,  # 1-hour grace window to survive sleep/event loop delays
        coalesce=True,            # Combine missed runs into a single run
        replace_existing=True
    )

    # 2. Run US Market Open order execution Monday-Friday at 09:30 ET
    logger.info("Setting up US Market Open order execution at 09:30 ET (America/New_York)")
    scheduler.add_job(
        market_open_execution_job,
        'cron',
        day_of_week='mon-fri',
        hour=9,
        minute=30,
        timezone=TIMEZONE_ET,
        id="us_market_open_order_execution",
        name="US Market Open Order Execution",
        misfire_grace_time=3600,
        coalesce=True,
        replace_existing=True
    )

    # 3. Run US Market Close exit evaluation Monday-Friday at 16:00 ET
    logger.info("Setting up US Market Close exit evaluation at 16:00 ET (America/New_York)")
    scheduler.add_job(
        market_close_evaluation_job,
        'cron',
        day_of_week='mon-fri',
        hour=16,
        minute=0,
        timezone=TIMEZONE_ET,
        id="us_market_close_exit_evaluation",
        name="US Market Close Exit Evaluation",
        misfire_grace_time=3600,
        coalesce=True,
        replace_existing=True
    )

    return scheduler
