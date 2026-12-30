# watchlist-and-lookup Specification

## Purpose

Enables users to pin stocks to a persistent personal watchlist, run on-demand single-ticker fundamental and flow research reusing existing decoupled engines, and keep watched tickers monitored daily without biasing discovery leaderboards, synthesis cohorts, or automated paper trading.

## Requirements

### Requirement: Persistent Watchlist CRUD API
The backend SHALL persist personal watchlist items in a `watchlist_items` table and expose `/api/watchlist` endpoints to list, add, update, and remove watched tickers. Each ticker symbol SHALL be normalized to uppercase and deduplicated.

#### Scenario: Add a ticker to the watchlist
- **WHEN** a client sends `POST /api/watchlist` with `{ "ticker": "msft", "notes": "Core holding", "tags": ["owned"] }`
- **THEN** the backend stores `"MSFT"` with the provided notes and tags, and returns HTTP 201 (or 200) with the created watchlist item.

#### Scenario: Duplicate ticker rejected or idempotently handled
- **WHEN** a client sends `POST /api/watchlist` for a ticker that is already on the watchlist
- **THEN** the backend returns HTTP 409 Conflict with a clear detail message instead of creating a duplicate row.

#### Scenario: List watchlist items with latest intelligence summary
- **WHEN** a client requests `GET /api/watchlist`
- **THEN** the backend returns all watchlist items ordered by `added_at` descending, enriched with available latest `CoreEquityReport` summary fields (`company_name`, `current_price`, `target_price`, `risk_score`, `last_researched_at`) and counts of recent Form 4 and Congressional trades.

#### Scenario: Update notes or tags
- **WHEN** a client sends `PATCH /api/watchlist/{ticker}` with updated `notes` and/or `tags`
- **THEN** the backend updates the matching item, bumps `updated_at`, and returns the updated record.

#### Scenario: Remove a ticker from the watchlist
- **WHEN** a client sends `DELETE /api/watchlist/{ticker}`
- **THEN** the backend deletes the watchlist entry without deleting any historical reports or raw trade records, returning HTTP 200.

### Requirement: On-Demand Single-Ticker Lookup
The backend SHALL expose `POST /api/lookup/{ticker}` (accepting an optional `force_refresh` boolean query parameter, default `false`) that validates the ticker symbol, reuses Core Equity Intelligence (respecting the 6-hour cache unless `force_refresh=true`), fetches Form 4 BUY/SELL flows, and scans the option chain.

#### Scenario: Lookup cold ticker
- **WHEN** a client sends `POST /api/lookup/COST` for a valid ticker with no recent `CoreEquityReport`
- **THEN** the backend generates and persists a `CoreEquityReport`, fetches and persists available Form 4 flows into `insider_trades_raw`, scans options chain data, and returns a summary JSON with `core_intel_cached: false`.

#### Scenario: Lookup respects 6-hour cache
- **WHEN** a client sends `POST /api/lookup/COST` with `force_refresh=false` and a `CoreEquityReport` exists from less than 6 hours ago
- **THEN** the backend reuses the cached `CoreEquityReport` without invoking the LLM again and returns `core_intel_cached: true`.

#### Scenario: Force refresh bypasses cache
- **WHEN** a client sends `POST /api/lookup/COST?force_refresh=true`
- **THEN** the backend regenerates `CoreEquityReport` even if a cached record is less than 6 hours old.

#### Scenario: Invalid ticker symbol rejected before LLM call
- **WHEN** a client sends `POST /api/lookup/INVALIDXYZ123` for a symbol with no valid market data
- **THEN** the backend returns HTTP 404 (or 400) with a descriptive error and does not persist a `CoreEquityReport`.

#### Scenario: Lookup does not pollute discovery or calibration tables
- **WHEN** `POST /api/lookup/{ticker}` completes for any ticker
- **THEN** the backend SHALL NOT insert rows into `daily_tickers`, `smart_money_tickers`, `options_whale_tickers`, or `synthesis_reports`.

### Requirement: Unbiased Watchlist Pipeline Monitoring (Option A)
During scheduled or full pipeline runs, the backend SHALL refresh raw Form 4 flows, option chain scans, and cached Core Equity Intelligence for all watchlist tickers without forcing them into ranked discovery leaderboards or synthesis cohorts.

#### Scenario: Watchlist tickers included in Form 4 flow ingestion
- **WHEN** the Smart Money pipeline runs and the watchlist contains `["COST", "MSFT"]`
- **THEN** `COST` and `MSFT` are unioned into the Form 4 flow target list so their latest insider BUY/SELL filings are saved to `insider_trades_raw`, while the ranked `smart_money_tickers` top-N leaderboard remains strictly determined by discovery scoring.

#### Scenario: Watchlist tickers included in options scan pool
- **WHEN** the Whale Options pipeline runs and the watchlist contains `["COST"]`
- **THEN** `COST` is included in the scanned option-chain pool, and only enters `options_whale_tickers` / `options_whale_reports` if it organically ranks within the configured top-N threshold.

#### Scenario: Watchlist Core Intel kept fresh
- **WHEN** the full multi-engine pipeline completes
- **THEN** every watchlist ticker has its `CoreEquityReport` refreshed (reusing the 6-hour cache if already updated earlier in the same run).

