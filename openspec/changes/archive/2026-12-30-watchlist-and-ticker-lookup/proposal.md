## Why

StockPicker is currently push-only: users can only inspect tickers surfaced by the daily discovery engines (Reddit momentum, SEC Form 4 / Congressional clusters, or unusual whale options). There is no way to look up and research an arbitrary ticker on demand, or maintain a personal watchlist of stocks the user owns or tracks.

Adding an on-demand ticker lookup and personal watchlist unlocks everyday equity research while reusing the existing decoupled Core Equity Intel, Form 4, Options, and Research Agent drawer components — and keeping discovery leaderboards, synthesis cohorts, and automated paper trading unbiased (Option A).

## What Changes

- **Persistent Watchlist Model & CRUD API**: Add a `watchlist_items` SQLite table (`ticker`, optional `notes`, `tags`, `added_at`, `updated_at`) and REST endpoints under `/api/watchlist` (`GET`, `POST`, `PATCH /{ticker}`, `DELETE /{ticker}`).
- **On-Demand Single-Ticker Lookup API**: Add `POST /api/lookup/{ticker}` (with optional `?force_refresh=true`) that validates the symbol via `yfinance`, reuses `research_core_equity_intel()` (respecting the 6-hour cache by default), fetches Form 4 BUY/SELL flows (`fetch_form4_flows_for_tickers`), and scans the option chain (`fetch_options_data_for_ticker`) — without inserting into discovery leaderboards (`daily_tickers`, `smart_money_tickers`, `options_whale_tickers`) or `synthesis_reports`.
- **Unbiased Pipeline Integration (Option A)**:
  - `smart_money_pipeline.py` unions watchlist tickers into `flow_targets` so Form 4 BUY/SELL filings stay fresh in `insider_trades_raw`.
  - `options_pipeline.py` unions watchlist tickers into its scanning `pool` so option chains are evaluated daily.
  - `pipeline.py` (or a dedicated step at the end of `run_full_pipeline`) refreshes `CoreEquityReport` for watchlist tickers using the existing 6-hour cache.
  - Ranked top-5 discovery tables and `synthesis_reports` remain strictly discovery-driven so walk-forward calibration (`backtest_engine.py`) and the paper trading portfolio stay unbiased.
- **Dashboard UX**:
  - Add a dedicated `/watchlist` page displaying pinned tickers with latest price, Core Intel risk score, recent Form 4 / Congress activity count, last researched timestamp, editable notes/tags, and quick-remove / force-refresh actions.
  - Add a compact ticker lookup input in `Navbar.tsx` that navigates to `/report/[ticker]` (prompting/triggering on-demand lookup when no report exists yet).
  - Add a Watchlist `★` bookmark toggle and "Refresh Research" action on `/report/[ticker]`, and show a subtle `★` indicator on discovery cards for tickers already on the watchlist.
- **Research Agent Context Fix for Raw-Only Overlays**: Ensure `/report/[ticker]` enables the `smart_money` context checkbox in `ResearchAgentDrawer` whenever raw Form 4 / Congressional flow records exist, even without an LLM `SmartMoneyReport`.

## Capabilities

### New Capabilities
- `watchlist-and-lookup`: Personal watchlist persistence, CRUD endpoints, on-demand single-ticker lookup reusing existing Core Intel / Form 4 / Options fetchers, and unbiased Option A pipeline monitoring.

### Modified Capabilities
- `dashboard-frontend`: Add `/watchlist` page, Navbar ticker lookup search bar, Watchlist `★` toggle and refresh control on `/report/[ticker]`, and watched-ticker indicators in discovery feeds.
- `ticker-research-agent`: Enable `smart_money` availability in `ResearchAgentDrawer` when raw Form 4 / Congress ledger rows exist without a full `SmartMoneyReport`.

## Impact

- **Backend**:
  - `backend/app/models.py` (new `WatchlistItem` ORM model)
  - `backend/app/crud.py` (watchlist CRUD + summary query joining latest `core_equity_reports`, raw Form 4 / Congress counts)
  - `backend/app/lookup_service.py` (new focused helper orchestrating ticker validation, Core Intel reuse, Form 4 flows, and options chain scan)
  - `backend/app/main.py` (`/api/watchlist*`, `/api/lookup/{ticker}` endpoints; optional `in_watchlist` flag / raw ledger availability in `/api/master/report/{ticker}`)
  - `backend/app/smart_money_pipeline.py`, `backend/app/options_pipeline.py`, `backend/app/pipeline.py` (Option A watchlist union)
  - `backend/tests/` (new unit & API integration tests for watchlist CRUD, lookup caching/unbiasedness, and schema integrity)
- **Frontend**:
  - `frontend/src/app/watchlist/page.tsx` (new page)
  - `frontend/src/components/Navbar.tsx` (compact ticker search input + Watchlist link/icon)
  - `frontend/src/app/report/[ticker]/page.tsx` (Watchlist `★` toggle, Refresh Research button, empty-state trigger for cold tickers, `smart_money` availability fix)
  - Discovery feed pages (`/`, `/smart-money`, `/synthesis`) for subtle `★` badge
- **Docs**: `README.md` updated upon implementation to document `/watchlist`, `/api/watchlist*`, `/api/lookup/{ticker}`, and the Option A monitoring design choice.

