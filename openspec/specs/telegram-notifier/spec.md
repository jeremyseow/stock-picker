# telegram-notifier Specification

## Purpose
Dispatches automated, self-contained, mobile-friendly Telegram alerts for the Cross-Engine Daily Briefing, new Watchlist filings, and Paper Portfolio market-open/close events.

## Requirements

### Requirement: Consolidated Daily Intelligence Digest
The system SHALL format and transmit a single self-contained Cross-Engine Daily Briefing to the configured Telegram chat or channel whenever the full multi-engine pipeline (`run_full_pipeline`) finishes executing, rather than sending a retail-only digest from the retail pipeline.

#### Scenario: Dispatch Digest on Pipeline Completion
- **WHEN** `run_full_pipeline()` finishes running Engines 1–3, Cross-Engine Synthesis, and Watchlist Core Intel refresh
- **THEN** the system selects up to the top 5 non-`The Retail Trap` records from the latest `synthesis_reports` ordered by `timing_edge_score` descending (tie-breaking on `max(smart_money_conviction, whale_options_score)` descending) and dispatches a self-contained HTML message containing no required external links.

#### Scenario: Exclude The Retail Trap from Daily Briefing
- **WHEN** the latest `synthesis_reports` include tickers classified as `The Retail Trap`
- **THEN** those tickers are excluded from the Daily Briefing picks.

#### Scenario: Standalone retail trigger does not send partial digest
- **WHEN** `run_retail_pipeline()` runs independently (e.g., via manual retail trigger)
- **THEN** no partial retail-only Telegram digest is dispatched.

### Requirement: Graceful Degradation When Unconfigured or Offline
The notification service SHALL verify the presence of Telegram credentials before attempting transmission, and SHALL NOT cause the pipeline run or scheduled job to fail if credentials are missing or if the Telegram API call fails.

#### Scenario: Unset Telegram Credentials
- **WHEN** `TELEGRAM_BOT_TOKEN` or `TELEGRAM_CHAT_ID` is missing from the environment
- **THEN** the system logs an informational message indicating that Telegram notifications are disabled, and cleanly completes the pipeline without throwing an exception.

#### Scenario: Telegram API Request Failure
- **WHEN** the Telegram Bot API endpoint returns an HTTP error code or network timeout
- **THEN** the system logs the error with details and allows the pipeline run to conclude successfully.

### Requirement: Rich Formatting and Smart Money Badges
Each Daily Briefing pick and event alert SHALL use Telegram HTML formatting, emoji indicators, and self-contained text fields (including a `Reason:` line for Daily Briefing picks) so the message is informative and readable on mobile without opening any dashboard link.

#### Scenario: Format Ticker Summary
- **WHEN** a synthesis record is rendered in the Daily Briefing
- **THEN** it displays ticker symbol, archetype badge, `timing_edge_score`, live price → target price (with upside %), active engine signals (Retail, Smart Money, and/or Whale Options), Core Intel risk level, paper portfolio eligibility/bracket, and a concise `Reason:` explaining the setup.

#### Scenario: Include Watchlist Snapshot Footer
- **WHEN** the user has one or more tickers on the personal watchlist during a Daily Briefing
- **THEN** the briefing appends a compact Watchlist Snapshot showing each watched ticker's latest price, risk score, and count of new filings detected during that run.

#### Scenario: Enforce Telegram 4096-character limit
- **WHEN** any formatted Telegram message exceeds 4,096 characters
- **THEN** the notifier truncates the message cleanly at a newline boundary before transmission so the Telegram API accepts the payload.

### Requirement: Watchlist New Filings Alert
The system SHALL detect newly captured Form 4 (`insider_trades_raw`) and Congressional (`congress_trades_raw`) filings for watchlist tickers during each full pipeline run and send a self-contained Telegram alert only when at least one new filing is detected.

#### Scenario: New watchlist filing detected
- **WHEN** one or more Form 4 or Congressional rows with `captured_at >= run_started_at` exist for watchlist tickers after pipeline execution
- **THEN** the system dispatches a Watchlist Filing Alert detailing ticker, filing source (Form 4 or Congress), transaction type, filer/role, share/value details, and filing date.

#### Scenario: No new watchlist filings
- **WHEN** zero new Form 4 or Congressional rows were captured for watchlist tickers during the pipeline run
- **THEN** the system skips sending the Watchlist Filing Alert.

### Requirement: Paper Portfolio Market Open and Close Alerts
The system SHALL dispatch self-contained Telegram alerts for scheduled Paper Portfolio executions at US Market Open (09:30 ET) and always dispatch an end-of-day summary at US Market Close (16:00 ET).

#### Scenario: Market open orders executed
- **WHEN** the scheduled market-open job executes one or more BUY orders
- **THEN** the system sends a Portfolio Market Open Fills alert listing each filled ticker, shares, fill price, dollar amount, archetype, stop-loss and take-profit levels, plus updated open slots and cash balance.

#### Scenario: Market open with zero orders executed
- **WHEN** the scheduled market-open job executes zero orders
- **THEN** the system skips sending a Market Open Fills alert.

#### Scenario: Market close always sends summary
- **WHEN** the scheduled market-close job finishes evaluating exits and recording the daily snapshot
- **THEN** the system ALWAYS sends a Portfolio Market Close summary listing any positions exited that day (ticker, exit reason, holding days, realized PnL $ and %, SPY alpha %) along with total equity, total return %, SPY return %, excess alpha %, open slots, and cash balance.

### Requirement: Per-Alert-Type Deduplication
The notification service SHALL deduplicate identical messages per `alert_type` within a 5-minute cooldown window so distinct alert types sent back-to-back do not suppress one another.

#### Scenario: Distinct alerts sent sequentially
- **WHEN** a Cross-Engine Daily Briefing and a Watchlist Filing Alert are dispatched within 5 minutes of each other
- **THEN** both messages are transmitted without one suppressing the other.
