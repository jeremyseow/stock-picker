## 1. Backend Agent Proxy & Context Assembly

- [x] 1.1 Create `backend/app/agent_proxy.py` with `AGENT_ROUTER_URL` configuration (default `http://localhost:8001`), deterministic session ID helper (`stockpicker-{TICKER}`), and `httpx` client wrappers with appropriate timeouts (`120s` chat, `10s` sessions, `5s` health), forwarding optional ephemeral `context` directly to `agent-router`'s `POST /chat`.
- [x] 1.2 Implement toggleable ticker context builder in `backend/app/agent_proxy.py` supporting the 6 sections (`synthesis`, `core`, `smart_money`, `retail`, `options`, `valuation_news`), reusing existing SQLite CRUD/Engine 2 ledger builders and respecting optional historical `date` snapshots.
- [x] 1.3 Add FastAPI router endpoints (`GET /api/agent/health`, `POST /api/agent/chat`, `GET /api/agent/sessions/{ticker}`, `DELETE /api/agent/sessions/{ticker}`) and include the router in `backend/app/main.py`.

## 2. Backend Unit & API Verification

- [x] 2.1 Add `backend/tests/test_agent_proxy.py` covering context serialization for individual and combined sections, historical date handling, health check (online/offline), resumable session history passthrough, session reset, and mocked chat forwarding with/without `context` (happy path, 503 offline, 504 timeout).
- [x] 2.2 Run `backend/.venv/Scripts/pytest.exe backend/tests` and verify all existing and new tests pass.

## 3. Frontend Slide-Over Research Drawer

- [x] 3.1 Install `react-markdown` and `remark-gfm` in `frontend/package.json`.
- [x] 3.2 Create `frontend/src/components/ResearchAgentDrawer.tsx` implementing the right-side dark-themed slide-over drawer with collapsible 6-section context checkboxes (auto-disabling unavailable sections), conditional `include_context` tracking, resumable session history loading, "Reset Chat" action, starter prompt chips, Markdown message rendering, elapsed thinking timer, and offline/error banner.
- [x] 3.3 Mount `ResearchAgentDrawer` and add the "🤖 Ask Research Agent" trigger button in `frontend/src/app/report/[ticker]/page.tsx` (automatically covering `/master/[ticker]`), passing the active ticker, report availability flags, and optional `reportDate`.

## 4. Build, Integration & Documentation Verification

- [x] 4.1 Run `npm --prefix frontend run build` and verify zero TypeScript or production build errors.
- [x] 4.2 Update `README.md` with the Agent Router integration architecture, `AGENT_ROUTER_URL` environment variable, and Research Agent drawer usage instructions.
- [x] 4.3 Smoke-test end-to-end against live `agent-router` on `http://localhost:8001` (health, context-injected chat turn, resumable session reload, and reset).

