## Context

Currently `backend/app/telegram_notifier.py` provides `format_daily_digest()` and `send_daily_digest()` using a single module-level `_last_sent_hash` and is only called from `retail_pipeline.py:115`. As a result, subscribers only receive Reddit momentum picks and nothing from Smart Money, Whale Options, Paper Portfolio executions/exits, or Watchlist filings.

See `proposal.md` for motivation and scope.

## Goals / Non-Goals

**Goals:**
- Deliver self-contained, mobile-friendly Telegram HTML messages (zero localhost links required) under Telegram's 4,096-character limit.
- Align Daily Briefing ranking directly with `portfolio_engine.py`'s priority (`timing_edge_score` desc), tie-broken by `max(smart_money_conviction, whale_options_score)` desc, excluding `The Retail Trap`.
- Notify only on actionable new Watchlist filings (`captured_at >= run_started_at`) and executed Market Open fills, while always sending the Market Close portfolio summary.
- Keep all notification calls strictly non-blocking and fault-tolerant (never raise into pipelines or scheduler jobs).

**Non-Goals:**
- Synthesis archetype transition/shift alerts.
- Including `The Retail Trap` tickers in the Cross-Engine Daily Briefing.
- Changing `synthesis_engine.py`'s scoring math or `portfolio_engine.py`'s trade qualification rules.
- Interactive Telegram bot commands / webhooks (outbound-only `sendMessage`).

## Decisions

### 1. Centralized Low-Level Sender + Per-Alert-Type Deduplication
- Introduce `_send_telegram_html(alert_type: str, message_html: str, ...) -> bool` in `telegram_notifier.py`.
- Replace global `_last_sent_hash` / `_last_sent_timestamp` with `_last_sent_by_type: dict[str, tuple[str, float]]` keyed by `alert_type` (`"daily_briefing"`, `"watchlist_filings"`, `"portfolio_open"`, `"portfolio_close"`), using a 5-minute cooldown for identical hashes of the same alert type.
- Apply `_truncate_telegram_html(text: str, max_len: int = 4096)` safely (truncating cleanly at a newline boundary before adding a short `…(truncated)` note) so Telegram never returns HTTP 400.

### 2. Cross-Engine Daily Briefing Selection & Content
- In `pipeline.py` (after Step 5 Watchlist Core Intel refresh), query the latest `synthesis_reports` batch (`get_latest_synthesis_reports(db)`), filter out `archetype == "The Retail Trap"`, and sort by:
  `(r.timing_edge_score or 0.0, max(r.smart_money_conviction or 0.0, r.whale_options_score or 0.0))` descending.
- Take top 5 entries. Enrich each with:
  - Latest `CoreEquityReport` (`company_name`, `current_price`, `target_price`, `risk_score`)
  - Engine badges (Retail rank/mentions, Smart Money rank/conviction/flow label, Options whale score/P/C ratio)
  - Paper portfolio eligibility hint (`Eligible` when archetype in `{"The Rocket", "Silent Accumulation"}` and `timing_edge_score >= 75.0` and not already open/cooling off; otherwise `Watching` / `Info`)
  - `Reason:` using `synthesis_diagnosis` (falling back to Core Intel `actionable_insight`), concise enough to fit 5 full picks comfortably under 4,096 chars.
- Append a compact **Watchlist Snapshot** footer from `get_watchlist_summaries(db)` listing each watched ticker's latest price, risk score, and count of new filings captured in this run.

### 3. Exact New-Filing Detection for Watchlist Alert
- Capture `run_started_at = datetime.now(timezone.utc)` at the start of `run_full_pipeline()`.
- After Step 5, query `insider_trades_raw` and `congress_trades_raw` where `UPPER(ticker) IN (watchlist_syms)` and `captured_at >= run_started_at`.
- Because `save_insider_trades_raw` and `save_congress_trades_raw` deduplicate existing filings on insert, only genuinely **new** filings have `captured_at >= run_started_at`.
- If 0 new filings exist, skip sending the Watchlist Filings alert (zero noise).

### 4. Portfolio Execution & Close Summary Dispatch in `scheduler.py`
- `market_open_execution_job()`: After `execute_market_open_orders(session)`, if `res.get("executed")` is non-empty, fetch current portfolio summary KPIs (`open_positions_count`, `max_positions`, `cash_balance`) and call `send_portfolio_open_alert()`.
- `market_close_evaluation_job()`: After `evaluate_market_close_exits(session)`, **always** fetch portfolio summary KPIs + latest snapshot (`spy_return_pct`, `excess_alpha_pct`) and call `send_portfolio_close_alert()`, listing today's closed exits (if any) and EOD equity/SPY benchmark summary.

### 5. Move Digest Out of `retail_pipeline.py`
- Remove `await send_daily_digest(processed_summaries)` from `retail_pipeline.py` so manual single-engine retail triggers do not send partial digests.
- Keep `format_daily_digest()` / `send_daily_digest()` cleanly updated or aliased if referenced by CLI tools (`send_test_telegram.py`).

## Risks / Trade-offs

- **[Risk] Naive UTC `captured_at` vs timezone-aware `run_started_at` comparison in SQLite** → Mitigation: Strip `tzinfo` (`run_started_at.replace(tzinfo=None)`) when comparing against SQLite `DateTime` columns (or normalize both sides), matching existing repo patterns.
- **[Risk] Busy day with 5 rich picks + many watchlist filings exceeds 4,096 chars** → Mitigation: Per-field length caps (e.g. `Reason:` max ~240 chars) plus `_truncate_telegram_html()` safety guard.
- **[Risk] Missing `portfolio_snapshots` on first close run** → Mitigation: Gracefully render `N/A` for SPY/Alpha when no snapshot exists yet.

