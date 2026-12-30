## 1. Data Model & CRUD Layer

- [x] 1.1 Add standalone `WatchlistItem` ORM model (`watchlist_items` table: `id`, unique uppercase `ticker`, `notes`, JSON `tags`, `added_at`, `updated_at`) in `backend/app/models.py` without adding reverse FKs to Layer 1/Layer 2 discovery tables.
- [x] 1.2 Add async CRUD helpers in `backend/app/crud.py`: `get_watchlist_items`, `get_watchlist_tickers`, `get_watchlist_item_by_ticker`, `add_watchlist_item`, `update_watchlist_item`, `delete_watchlist_item`, and an enriched summary query joining latest `core_equity_reports` and recent Form 4 / Congress counts.

## 2. On-Demand Lookup Service & API Endpoints

- [x] 2.1 Create `backend/app/lookup_service.py` implementing `validate_ticker_symbol()` (via `yfinance` in `asyncio.to_thread`) and `lookup_ticker(ticker, db, force_refresh=False)` reusing `research_core_equity_intel()`, `fetch_form4_flows_for_tickers()`, and `fetch_options_data_for_ticker()` with fault-isolated `asyncio.gather` and zero writes to discovery leaderboards or `synthesis_reports`.
- [x] 2.2 Add REST endpoints in `backend/app/main.py`: `GET /api/watchlist`, `POST /api/watchlist` (409 on duplicate), `PATCH /api/watchlist/{ticker}`, `DELETE /api/watchlist/{ticker}`, and `POST /api/lookup/{ticker}` (supports `?force_refresh=true`, returns 400/404 for invalid symbols).
- [x] 2.3 Include `in_watchlist: bool` in `GET /api/master/report/{ticker}` payload in `backend/app/main.py`.

## 3. Unbiased Pipeline Integration (Option A)

- [x] 3.1 Union watchlist tickers into `flow_targets` in `backend/app/smart_money_pipeline.py` so Form 4 BUY/SELL filings stay fresh in `insider_trades_raw` without altering top-N discovery scoring.
- [x] 3.2 Union watchlist tickers into `pool` in `backend/app/options_pipeline.py` so option chains are scanned daily and only enter `options_whale_tickers` / `options_whale_reports` if organically ranked top-N.
- [x] 3.3 Refresh `CoreEquityReport` (respecting the 6-hour cache) for watchlist tickers at the end of `run_full_pipeline()` in `backend/app/pipeline.py`, isolating per-ticker failures.

## 4. Frontend UI & Research Agent Context Fix

- [x] 4.1 Create `frontend/src/app/watchlist/page.tsx` displaying pinned tickers with latest price, risk score badge, Form 4 / Congress counts, last researched timestamp, add-ticker form, inline notes/tags editor, Refresh action, Remove action, and empty state.
- [x] 4.2 Update `frontend/src/components/Navbar.tsx` to add a compact `/watchlist` link and a ticker lookup search input that routes to `/report/{TICKER}`.
- [x] 4.3 Update `frontend/src/app/report/[ticker]/page.tsx` with a Watchlist `★` toggle button, a "Refresh Research" button (`POST /api/lookup/{TICKER}?force_refresh=true`), a cold-ticker empty state with "Run Deep Research" button on 404, and update `ResearchAgentDrawer` `smart_money` availability to include raw `inflow_ledger` / `outflow_ledger` rows.
- [x] 4.4 Add subtle `★` watched-ticker indicators on discovery cards in `/`, `/smart-money`, and `/synthesis` using `/api/watchlist`.

## 5. Tests & Documentation

- [x] 5.1 Add backend tests in `backend/tests/test_watchlist_and_lookup.py` covering watchlist CRUD, duplicate 409 handling, enriched summaries, lookup caching / `force_refresh`, invalid symbol rejection, unbiasedness (no writes to `daily_tickers`, `smart_money_tickers`, `options_whale_tickers`, or `synthesis_reports`), and Option A pipeline union.
- [x] 5.2 Run `uv run python -m pytest tests/` in `backend` (including `test_schema_integrity.py`) and `npm run build` in `frontend` to verify zero regressions.
- [x] 5.3 Update `README.md` with `/watchlist`, `/api/watchlist*`, `/api/lookup/{ticker}`, and the Option A unbiased watchlist monitoring design choice.

