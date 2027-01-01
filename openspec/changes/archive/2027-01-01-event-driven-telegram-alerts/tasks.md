## 1. Notification Core & Formatters

- [x] 1.1 Refactor `backend/app/telegram_notifier.py` with a shared `_send_telegram_html(alert_type, message_html, ...)` helper, per-`alert_type` 5-minute deduplication cache (`_last_sent_by_type`), and clean newline-boundary 4,096-character truncation helper (`_truncate_telegram_html`).
- [x] 1.2 Implement `format_cross_engine_briefing()` and `send_cross_engine_briefing()` in `backend/app/telegram_notifier.py` displaying top 5 non-`The Retail Trap` picks (archetype, score, price → target + upside %, Retail/Smart Money/Options signals, risk score, portfolio eligibility/bracket, and `Reason:`) plus Watchlist Snapshot footer, with zero required external links.
- [x] 1.3 Implement `format_watchlist_filings_alert()` / `send_watchlist_filings_alert()` and `format_portfolio_open_alert()` / `send_portfolio_open_alert()` and `format_portfolio_close_alert()` / `send_portfolio_close_alert()` in `backend/app/telegram_notifier.py` with rich mobile-first HTML formatting.

## 2. Pipeline & Scheduler Wiring

- [x] 2.1 Remove the retail-only `send_daily_digest()` call from `backend/app/retail_pipeline.py` so standalone retail runs do not dispatch partial digests.
- [x] 2.2 Add a helper in `backend/app/crud.py` (or `pipeline.py`) to query newly captured `InsiderTradesRaw` and `CongressTradesRaw` rows for watchlist tickers where `captured_at >= run_started_at` (naive UTC compatible with SQLite).
- [x] 2.3 Update `run_full_pipeline()` in `backend/app/pipeline.py` to capture `run_started_at`, assemble top 5 non-`The Retail Trap` synthesis picks (sorted by `timing_edge_score` desc, tie-breaking on `max(smart_money_conviction, whale_options_score)` desc) + Watchlist Snapshot, dispatch the Cross-Engine Daily Briefing, and dispatch the Watchlist Filings Alert only when ≥ 1 new filing exists.
- [x] 2.4 Update `market_open_execution_job()` and `market_close_evaluation_job()` in `backend/app/scheduler.py` to send Portfolio Market Open Fills (only when ≥ 1 order executed) and always send Portfolio Market Close Summary (exits today if any + EOD equity, return %, SPY %, excess alpha %, slots, cash).
- [x] 2.5 Update `backend/send_test_telegram.py` to preview/send the new Cross-Engine Daily Briefing format.

## 3. Tests & Documentation

- [x] 3.1 Update and expand `backend/tests/test_telegram_notifier.py` covering Cross-Engine Briefing formatting (`Reason:`, `The Retail Trap` excluded, Watchlist Snapshot footer), Watchlist Filings alert (sent when new, skipped when empty), Portfolio Open (sent on fills, skipped on 0 fills) and Close (always sent), per-alert-type deduplication, and 4,096-character truncation.
- [x] 3.2 Run `uv run python -m pytest tests/test_telegram_notifier.py` and verify the full backend test suite (`uv run python -m pytest tests/`) passes with zero regressions.
- [x] 3.3 Update `README.md` to document the 4 event-driven Telegram alert streams (Cross-Engine Daily Briefing, Watchlist Filings, Market Open Fills, Market Close Summary).

