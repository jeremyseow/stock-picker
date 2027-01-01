import asyncio
import logging
from dotenv import load_dotenv

load_dotenv()

from app.database import AsyncSessionLocal, init_db
from app.pipeline import build_cross_engine_briefing_payload
from app.telegram_notifier import format_cross_engine_briefing, send_cross_engine_briefing

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")


async def main():
    await init_db()
    async with AsyncSessionLocal() as db:
        picks, watchlist_snapshot, _ = await build_cross_engine_briefing_payload(db)
        if not picks and not watchlist_snapshot:
            print("No synthesis reports or watchlist items found in database to send.")
            return

        print(f"Previewing Cross-Engine Daily Briefing ({len(picks)} picks, {len(watchlist_snapshot)} watchlist):\n")
        print(format_cross_engine_briefing(picks, watchlist_snapshot=watchlist_snapshot))
        print("\nDispatching briefing to Telegram...")
        success = await send_cross_engine_briefing(picks, watchlist_snapshot=watchlist_snapshot)
        if success:
            print("[SUCCESS] Telegram notification delivered successfully! Check your Telegram chat.")
        else:
            print("[FAILED] Failed to send Telegram message. Check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in backend/.env.")


if __name__ == "__main__":
    asyncio.run(main())
