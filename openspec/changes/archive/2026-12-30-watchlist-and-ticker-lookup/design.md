## Context

StockPicker already has decoupled, single-ticker building blocks:
- `research_core_equity_intel(ticker, db, force_refresh=False)` with 6-hour caching in `core_equity_reports`.
- `fetch_form4_flows_for_tickers(tickers)` for arbitrary Form 4 BUY+SELL flows saved into `insider_trades_raw`.
- `fetch_options_data_for_ticker(ticker)` for single-ticker option chain scans.
- `GET /api/master/report/{ticker}` already returns `200 OK` when only `core_equity_reports` exists (merging any Form 4 / Congress raw rows via `build_engine2_insider_and_congress_payload`).
- `ResearchAgentDrawer` in `/report/[ticker]/page.tsx` is already mounted at the page root with per-section `availability` booleans, and `agent_proxy.py`'s `build_ticker_context()` falls back to `get_core_equity_report_by_ticker()` when no `SynthesisReport` exists.

See `proposal.md` for motivation and scope.

## Goals / Non-Goals

**Goals:**
- Persist a personal watchlist in SQLite (`watchlist_items`) with lightweight CRUD endpoints.
- Provide an on-demand ticker lookup endpoint (`POST /api/lookup/{ticker}`) that reuses existing engine functions and respects the 6-hour Core Intel cache by default.
- Keep scheduled discovery pipelines, top-5 leaderboards, `synthesis_reports`, `backtest_engine.py`, and `portfolio_engine.py` completely unbiased by manual watchlist/lookup tickers (Option A).
- Surface watchlist status, search, and lookup actions seamlessly in the existing dark-themed Next.js UI.
- Ensure `ResearchAgentDrawer` accurately detects raw Form 4 / Congress data availability even when no LLM `SmartMoneyReport` exists.

**Non-Goals:**
- Force-generating LLM `SmartMoneyReport` or `OptionsWhaleReport` records for watchlist tickers outside the top-5 discovery ranking (Option B).
- Writing ad-hoc lookup or watchlist tickers into `daily_tickers`, `smart_money_tickers`, `options_whale_tickers`, or `synthesis_reports`.
- Telegram alert subscriptions for watchlist events (deferred to a future change).
- Multi-user authentication / per-user watchlists (this is a single-user local workspace).

## Decisions

### 1. New Table: `watchlist_items` (Standalone, No Foreign Keys to Discovery Tables)
- Columns: `id` (PK), `ticker` (unique, indexed, uppercase), `notes` (nullable text), `tags` (JSON list of short strings, default `[]`), `added_at` (UTC datetime), `updated_at` (UTC datetime).
- *Rationale*: Keeps Layer 1/Layer 2 discovery schema integrity rules untouched (`test_schema_integrity.py`) and ensures deleting a watchlist item never cascades into historical reports.
- *Alternative considered*: Adding an `is_watched` boolean to `core_equity_reports` — rejected because `core_equity_reports` creates multiple historical rows per ticker over time.

### 2. Dedicated Orchestrator: `backend/app/lookup_service.py`
- Exposes `lookup_ticker(ticker: str, db: AsyncSession, force_refresh: bool = False) -> dict`.
- Steps:
  1. Normalize symbol via `TICKER_ALIASES` / `normalize_ticker()`.
  2. Validate symbol has live quote / basic info via `yfinance` (run in `asyncio.to_thread`). Return a clear 404/400 error if invalid/delisted rather than burning a Gemini call.
  3. Run `research_core_equity_intel(ticker, db=db, force_refresh=force_refresh)` (reuses 6-hour cache unless forced).
  4. In parallel (`asyncio.gather` with `return_exceptions=True` so partial scraper failures never fail the whole lookup):
     - Fetch Form 4 BUY/SELL flows via `fetch_form4_flows_for_tickers([ticker])` and persist via `save_insider_trades_raw()`.
     - Scan option chain via `fetch_options_data_for_ticker(ticker)` and persist unusual contracts (if any) via `save_options_whale_raw()` (or return live summary without creating a ranked leaderboard row).
  5. Return structured summary (`ticker`, `core_intel_cached`, `has_form4`, `has_congress`, `has_options_data`, `report_url`).
- *Rationale*: Keeps `main.py` thin, avoids duplicating scraper logic, and enforces strict fault isolation (e.g., if `yfinance` options chain is empty for an ETF, Core Intel still succeeds).

### 3. Option A Pipeline Union
- `smart_money_pipeline.py`: Load watchlist tickers from DB and union them into `flow_targets` (alongside `top_candidates` + `e1_syms`). Because `congress_trades_raw` is already scraped market-wide, Congressional disclosures for watchlist tickers are captured automatically.
- `options_pipeline.py`: Union watchlist tickers into the scan `pool`. They are scored identically alongside E1/E2/default universe tickers; they only enter `options_whale_tickers` / `options_whale_reports` if they genuinely rank in the top `limit`.
- `pipeline.py`: After Engine 1–3 and Synthesis complete, iterate over watchlist tickers and call `research_core_equity_intel(sym, db=db)` so every watched ticker has fresh fundamentals/SEC/news (reusing the 6-hour cache if already researched during Engines 1–3).
- *Rationale*: Gives the user daily refreshed intelligence on owned/tracked tickers while preserving unbiased calibration cohorts and paper-trading signals.

### 4. Cold-Ticker UX & Navbar Search
- `Navbar.tsx` gains a compact ticker input (submit navigates immediately to `/report/{TICKER}`).
- Wait on `/report/[ticker]` when `GET /api/master/report/{ticker}` returns 404: instead of a dead error page, show a clean **"No report yet for `${TICKER}`"** card with a **"Run Deep Research"** button that calls `POST /api/lookup/{TICKER}` and reloads the report upon completion (~10–25s inline loading state).
- *Alternative considered*: Triggering `POST /api/lookup/{ticker}` automatically on search submit — rejected because accidental typos would trigger expensive Gemini calls; explicit confirmation button prevents wasted tokens.

### 5. `smart_money` Availability Flag in `ResearchAgentDrawer`
- In `/report/[ticker]/page.tsx`, compute `smart_money` availability as:
  `Boolean(smOverlay?.has_data || (report.inflow_ledger?.length ?? 0) > 0 || (report.outflow_ledger?.length ?? 0) > 0)`
- In `agent_proxy.py`, `build_ticker_context()` already calls `build_engine2_insider_and_congress_payload()` when `"smart_money"` is requested, so raw-only Form 4 / Congress rows automatically populate the agent context without needing an LLM `SmartMoneyReport`.

## Risks / Trade-offs

- **[Risk] Slow Gemini + scraper latency (10–25s) on cold `POST /api/lookup/{ticker}`** → Mitigation: Validate symbol fast first, run Form 4 and Options in parallel via `asyncio.to_thread`, show clear step-agnostic loading feedback on `/report/[ticker]`, and reuse the 6-hour Core Intel cache by default.
- **[Risk] Large watchlist slows daily pipeline & increases Gemini token usage** → Mitigation: Deduplicate against tickers already researched by Engines 1–3 in the same run (6-hour cache handles this automatically) and keep errors per-ticker isolated so one bad symbol never aborts the pipeline.
- **[Risk] Navbar getting crowded with 7 existing links + Watchlist + search input** → Mitigation: Use a compact icon/pill link (`★ Watchlist` or `Watchlist`) and a slim search input (`w-28 focus:w-40 transition-all`) that stays responsive on smaller viewports.
- **[Risk] Accidental lookup of invalid symbols** → Mitigation: Normalize and check `yfinance` quote/price existence before invoking Gemini; return HTTP 400/404 with a helpful message.

## Migration Plan

- `init_db()` (SQLAlchemy `create_all`) creates `watchlist_items` automatically on startup.
- For existing SQLite databases, verify `watchlist_items` appears with expected columns and indexes; no alterations to existing `_raw`, `*_tickers`, or `_reports` tables are required.
- Rollback: Remove the new routes/UI and optionally drop `watchlist_items`; zero impact on discovery engines, calibration, or paper portfolio.

