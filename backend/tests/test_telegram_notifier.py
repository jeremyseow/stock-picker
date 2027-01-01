from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.telegram_notifier import (
    MAX_TELEGRAM_MESSAGE_LEN,
    _truncate_telegram_html,
    format_cross_engine_briefing,
    format_daily_digest,
    format_portfolio_close_alert,
    format_portfolio_open_alert,
    format_watchlist_filings_alert,
    get_recommendation_badge,
    get_smart_money_badge,
    reset_dedup_cache,
    send_cross_engine_briefing,
    send_daily_digest,
    send_portfolio_close_alert,
    send_portfolio_open_alert,
    send_watchlist_filings_alert,
)


@pytest.fixture(autouse=True)
def clear_dedup():
    reset_dedup_cache()
    yield
    reset_dedup_cache()


def test_recommendation_badges():
    assert "🟢" in get_recommendation_badge("BUY")
    assert "<b>BUY</b>" in get_recommendation_badge("BUY")
    assert "🔴" in get_recommendation_badge("SELL")
    assert "🟡" in get_recommendation_badge("HOLD")
    assert "⚪" in get_recommendation_badge(None)


def test_smart_money_badges():
    assert "📋" in get_smart_money_badge("No Form 4 Filings")
    assert "🔴" in get_smart_money_badge("Bearish Divergence: C-Suite Selling")
    assert "🟢" in get_smart_money_badge("Bullish Accumulation")
    assert "⚖️" in get_smart_money_badge("Neutral Flow")
    assert "⚖️" in get_smart_money_badge(None)


def test_truncate_telegram_html_respects_limit():
    long_text = "\n".join([f"Line {i}: " + ("x" * 60) for i in range(120)])
    assert len(long_text) > MAX_TELEGRAM_MESSAGE_LEN
    truncated = _truncate_telegram_html(long_text, MAX_TELEGRAM_MESSAGE_LEN)
    assert len(truncated) <= MAX_TELEGRAM_MESSAGE_LEN
    assert "(truncated)" in truncated


def test_format_cross_engine_briefing_excludes_retail_trap_and_uses_reason():
    picks = [
        {
            "ticker": "RTX",
            "company_name": "RTX Corp",
            "archetype": "Silent Accumulation",
            "timing_edge_score": 95.0,
            "current_price": 118.20,
            "target_price": 135.00,
            "risk_score": "Low",
            "retail_mentions": 0,
            "smart_money_rank": 1,
            "smart_money_conviction": 82.0,
            "smart_money_flow": "2 Congress + CEO Buy",
            "whale_options_score": 65.0,
            "put_call_ratio": 0.48,
            "portfolio_status": "✅ Eligible",
            "portfolio_bracket": "Stop -8% / TP +20% / ~22d",
            "reason": "Lawmakers and executives accumulated ahead of contract catalysts.",
        },
        {
            "ticker": "SMCI",
            "archetype": "The Retail Trap",
            "timing_edge_score": 15.0,
            "reason": "Should be excluded.",
        },
    ]
    watchlist = [
        {"ticker": "OUST", "current_price": 28.72, "risk_score": "High", "new_filings_count": 1}
    ]
    dt = datetime(2026, 12, 30, 13, 35, 0, tzinfo=timezone.utc)
    msg = format_cross_engine_briefing(picks, watchlist_snapshot=watchlist, run_date=dt)

    assert "StockPicker Daily Briefing — Dec 30, 2026" in msg
    assert "$RTX" in msg
    assert "Silent Accumulation" in msg
    assert "<b>Reason:</b>" in msg
    assert "SMCI" not in msg
    assert "Retail Trap" not in msg or "excl. Retail Traps" in msg
    assert "Watchlist Snapshot" in msg
    assert "$OUST" in msg
    assert "1 new filing(s)" in msg
    assert "http://" not in msg and "https://" not in msg


def test_format_watchlist_filings_alert():
    filings = [
        {
            "source": "Form 4",
            "ticker": "OUST",
            "transaction_type": "SELL",
            "filer": "Jane Director",
            "role": "Director",
            "shares": 5000,
            "price": "$34.00",
            "value": 170000.0,
            "filing_date": "2026-12-29",
        }
    ]
    msg = format_watchlist_filings_alert(filings)
    assert "Watchlist Filing Alert — 1 new filing" in msg
    assert "$OUST" in msg
    assert "Form 4" in msg
    assert "Jane Director" in msg
    assert "$170.0k" in msg


def test_format_portfolio_open_and_close_alerts():
    dt = datetime(2026, 12, 30, 14, 30, 0, tzinfo=timezone.utc)
    open_msg = format_portfolio_open_alert(
        executed=[
            {
                "ticker": "RTX",
                "archetype": "Silent Accumulation",
                "shares": 84,
                "entry_price": 118.20,
                "stop_loss": 108.74,
                "target_price": 141.84,
            }
        ],
        open_positions_count=5,
        max_positions=10,
        cash_balance=50120.0,
        run_date=dt,
    )
    assert "Market Open Fills" in open_msg
    assert "BUY $RTX" in open_msg
    assert "5/10" in open_msg

    close_msg = format_portfolio_close_alert(
        closed_positions=[
            {
                "ticker": "NVDA",
                "exit_reason": "TAKE_PROFIT",
                "holding_days": 7,
                "realized_pnl": 1240.0,
                "return_pct": 12.4,
                "excess_alpha_pct": 9.8,
            }
        ],
        summary={
            "total_equity": 103420.0,
            "total_return_pct": 3.42,
            "excess_alpha_pct": 1.57,
            "open_positions_count": 4,
            "max_positions": 10,
            "cash_balance": 60120.0,
        },
        spy_return_pct=1.85,
        run_date=dt,
    )
    assert "Market Close" in close_msg
    assert "TAKE_PROFIT" in close_msg
    assert "(7d)" in close_msg
    assert "$103,420.00" in close_msg
    assert "+1.85%" in close_msg


@pytest.mark.asyncio
async def test_per_alert_type_dedup_and_skip_rules():
    mock_resp = MagicMock()
    mock_resp.status_code = 200

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
        mock_post.return_value = mock_resp

        # Skipped when empty
        assert await send_watchlist_filings_alert([], bot_token="t", chat_id="1") is False
        assert await send_portfolio_open_alert([], bot_token="t", chat_id="1") is False
        assert mock_post.call_count == 0

        # Always sent for market close even with 0 exits
        assert (
            await send_portfolio_close_alert(
                closed_positions=[],
                summary={"total_equity": 100000.0, "total_return_pct": 0.0, "cash_balance": 100000.0},
                bot_token="t",
                chat_id="1",
            )
            is True
        )
        assert mock_post.call_count == 1

        # Distinct alert types sent back-to-back are NOT suppressed
        assert (
            await send_cross_engine_briefing(
                [{"ticker": "RTX", "archetype": "Silent Accumulation", "timing_edge_score": 95}],
                bot_token="t",
                chat_id="1",
            )
            is True
        )
        assert (
            await send_watchlist_filings_alert(
                [{"source": "Form 4", "ticker": "OUST", "transaction_type": "SELL", "filer": "Exec"}],
                bot_token="t",
                chat_id="1",
            )
            is True
        )
        assert mock_post.call_count == 3

        # Duplicate of same alert_type within 5 min IS suppressed
        assert (
            await send_watchlist_filings_alert(
                [{"source": "Form 4", "ticker": "OUST", "transaction_type": "SELL", "filer": "Exec"}],
                bot_token="t",
                chat_id="1",
            )
            is True
        )
        assert mock_post.call_count == 3


def test_legacy_format_daily_digest_uses_reason():
    digest = format_daily_digest(
        [
            {
                "rank": 1,
                "ticker": "NVDA",
                "recommendation": "BUY",
                "current_price": 100.0,
                "target_price": 150.0,
                "smart_money_verdict": "Bullish Accumulation",
                "actionable_insight": "Track Blackwell shipments.",
            }
        ],
        run_date=datetime(2026, 10, 31, 12, 0, 0, tzinfo=timezone.utc),
    )
    assert "<b>Reason:</b>" in digest
    assert "$100.00 ➔ Target: $150.00 (+50.0%)" in digest


@pytest.mark.asyncio
async def test_send_daily_digest_missing_env_skipped():
    with patch.dict("os.environ", {}, clear=True):
        res = await send_daily_digest([{"ticker": "AAPL"}], bot_token=None, chat_id=None)
        assert res is False
