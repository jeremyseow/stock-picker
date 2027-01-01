## Why

The current Telegram notification is triggered solely inside `retail_pipeline.py` and only reports Engine 1 (Reddit retail momentum) tickers. Users reading on mobile cannot open localhost dashboard links, so they need **self-contained, informative, link-free** alerts that summarize top picks across **all engines** — alongside actionable **Paper Portfolio execution/exit events** and **new Watchlist insider/Congressional filings**.

## What Changes

- **Replace Retail-Only Digest with Cross-Engine Daily Briefing**:
  - Move Telegram digest dispatch out of `retail_pipeline.py` to the end of `run_full_pipeline()` in `pipeline.py` (after Synthesis and Watchlist Core Intel refresh).
  - Rank top 5 candidates across `synthesis_reports` by `timing_edge_score` descending (tie-breaking on `max(smart_money_conviction, whale_options_score)` descending), **excluding `The Retail Trap`**.
  - Format each pick as a rich, self-contained mobile block with archetype, score, price → target (+upside %), cross-engine signals (Retail / Smart Money / Options), Core Intel risk score, paper portfolio eligibility/bracket, and `Reason:` (no links required).
  - Include a compact Watchlist Snapshot footer summarizing pinned tickers' latest price, risk score, and whether new filings arrived.
- **Add Watchlist Filings Alert**:
  - Detect **newly captured** Form 4 (`insider_trades_raw`) and Congressional (`congress_trades_raw`) rows for watchlist tickers during each full pipeline run (using `captured_at >= run_started_at`).
  - Send a dedicated self-contained Telegram alert **only when ≥ 1 new filing exists** (detailing ticker, source, transaction type, filer/role, shares, price/value, and filing date).
- **Add Paper Portfolio Event Alerts**:
  - **Market Open Fills (09:30 ET)**: Fire only when ≥ 1 position is executed, reporting ticker, shares, fill price, dollar allocation, archetype, stop-loss and take-profit prices/%, and updated open slots / cash balance.
  - **Market Close Summary (16:00 ET)**: **Always send** after market-close evaluation, listing any exits executed that day (ticker, exit reason, holding days, PnL $ and %, SPY alpha %) plus end-of-day total equity, return %, SPY return %, excess alpha %, open slots, and cash balance.
- **Per-Alert-Type Deduplication & 4,096-Char Safety**:
  - Replace the single global `_last_sent_hash` with a per-`alert_type` deduplication dictionary `(alert_type -> (sha256, timestamp))` so concurrent alerts (e.g., Daily Briefing + Watchlist Filings) do not suppress each other.
  - Enforce Telegram's 4,096-character limit with clean message truncation.
- **Explicitly Out of Scope**: Synthesis archetype shift alerts and `The Retail Trap` picks in the Daily Briefing are intentionally skipped.

## Capabilities

### Modified Capabilities
- `telegram-notifier`: Replace the retail-only digest with a self-contained Cross-Engine Daily Briefing (top 5, excluding `The Retail Trap`, using `Reason:`), add new Watchlist Filings alerts, add Paper Portfolio market-open fill and always-sent market-close summary alerts, and enforce per-alert-type deduplication + 4,096-character truncation.

## Impact

- **Backend**:
  - `backend/app/telegram_notifier.py` (new formatters/senders for Cross-Engine Briefing, Watchlist Filings, Portfolio Open Fills, Portfolio Close Summary; per-alert dedup; 4,096-char guard; keep `format_daily_digest`/`send_daily_digest` backward-compatible or cleanly updated)
  - `backend/app/retail_pipeline.py` (remove retail-only `send_daily_digest` dispatch)
  - `backend/app/pipeline.py` (capture `run_started_at`, dispatch Cross-Engine Briefing + Watchlist Filings Alert after step 5)
  - `backend/app/scheduler.py` (dispatch Portfolio Market Open fills alert when `executed` non-empty, and always dispatch Portfolio Market Close summary)
  - `backend/send_test_telegram.py` (update CLI test tool to preview/send the new Cross-Engine Daily Briefing)
  - `backend/tests/test_telegram_notifier.py` (update and expand tests for all 4 message types, dedup per alert type, truncation, and empty/unconfigured handling)
- **Docs**: Update `README.md` upon implementation to reflect the cross-engine and event-driven Telegram alert streams.

