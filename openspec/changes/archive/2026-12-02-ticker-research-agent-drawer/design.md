## Context

See `proposal.md` for motivation and scope. `stock-picker` runs a FastAPI backend backed by SQLite (`backend/app/main.py`, `crud.py`, `models.py`) and a Next.js App Router frontend (`frontend/src/app/report/[ticker]/page.tsx`, also re-exported by `/master/[ticker]`). Separately, the `agent-router` service runs locally in Docker at `http://localhost:8001` and exposes synchronous chat and Postgres-backed session APIs:
- `GET /health`
- `POST /chat` with `{ "message": str, "session_id": str, "context"?: str | null }` → `{ "response": str, "session_id": str, "agent_used": str }`
- `GET /chat/sessions/{session_id}` → `[{ "role": "user"|"model", "content": str, "created_at": datetime }]`
- `DELETE /chat/sessions/{session_id}` → `{ "status": "ok" }`

`agent-router` persists `req.message` in `chat_messages` and updates a rolling summary in `chat_sessions.summary` after each turn. Adding an optional, request-scoped `context` field to `POST /chat` injects grounding data into the Router Agent's system prompt without polluting `chat_messages` or requiring Postgres schema changes.

## Goals / Non-Goals

**Goals:**
- Provide a clean backend proxy in `stock-picker/backend` that assembles ticker intelligence from SQLite and communicates with `agent-router` over `httpx` with configurable `AGENT_ROUTER_URL`.
- Support 6 toggleable context facets matching the sections on the Unified Master Report, respecting historical `?date=YYYY-MM-DD` views.
- Preserve clean, resumable per-ticker chat transcripts across drawer closes, page reloads, and historical/live date switches without storing raw context blobs in `chat_messages`.
- Deliver a responsive, dark-themed slide-over drawer on the Unified Master Report with formatted Markdown replies and resilient offline/timeout UX.

**Non-Goals:**
- Modifying `agent-router`'s Postgres database schema or specialized worker prompts (changes to `agent-router` are strictly limited to the backward-compatible `context` field on `POST /chat` and preserving existing summaries in `ensure_chat_session`).
- Adding SSE/WebSocket token streaming (since `agent-router` `POST /chat` is synchronous).
- Mounting the drawer on non-master routes (`/retail/[ticker]`, `/smart-money/[ticker]`, `/analytics`, `/portfolio`).
- Persisting a duplicate chat message database inside `stock-picker`'s SQLite DB (`agent-router`'s Postgres remains the single source of truth for chat memory).

## Decisions

### 1. Backend Proxy in `stock-picker` vs. Direct Frontend Calls
- **Decision**: Route all chat, session history, reset, and health requests through `stock-picker/backend` (`/api/agent/*`).
- **Rationale**: Keeps `AGENT_ROUTER_URL` server-side, avoids browser CORS/network coupling to port `8001`, reuses existing backend DB assembly (`build_engine2_insider_and_congress_payload`, `get_options_whale_report_by_ticker`, and core/retail/smart-money/synthesis CRUD), and centralizes ticker context serialization and error mapping.
- **Alternative Considered**: Calling `http://localhost:8001/chat` directly from Next.js and building prompt context in React state. Rejected because it duplicates formatting logic in the browser and couples frontend clients directly to `agent-router`.

### 2. First-Class Ephemeral `context` Field on `agent-router` (Option A)
- **Decision**: Add an optional, request-scoped `context: Optional[str] = None` field to `agent-router`'s `ChatRequest` and `RouterDependencies`, injecting it into the Router Agent's dynamic system prompt (`### External Grounding Context`) only for that turn without persisting the raw context blob in `chat_messages`. Also fix `agent-router`'s session ensure query (`ensure_chat_session` using `ON CONFLICT DO NOTHING`) so prior turn summaries are preserved when `load_chat_session` runs. `stock-picker` sends `"context"` only when `include_context=True`, tracked via a `sessionStorage` context signature (`{TICKER}|{reportDate|'latest'}|{sortedSections}`) so context is injected on turn 1, when checkboxes change, or when switching between live and historical `?date=` views.
- **Rationale**: Keeps `chat_messages` clean in Postgres across both `stock-picker` and `agent-router`'s own UI, gives ticker intelligence stronger instruction hierarchy in the system prompt, eliminates fragile delimiter wrapping/stripping, and requires zero Postgres schema migrations.
- **Alternative Considered**: Delimiter wrapping inside `message` (replaced by the cleaner first-class `context` field), or persisting `context` in a new `chat_sessions.context` column (deferred as unnecessary while conditional re-injection + fixed rolling summary work cleanly).

### 3. Deterministic Per-Ticker Session ID
- **Decision**: Namespace session IDs as `stockpicker-{TICKER}` (uppercased, normalized through `TICKER_ALIASES`).
- **Rationale**: Enables seamless resumable conversations per ticker without adding a session-picker UI or extra SQLite tables, while isolating `stock-picker` sessions from general chats in `agent-router`'s own UI. A "Reset Chat" button calls `DELETE /api/agent/sessions/{ticker}` to clear Postgres history and reset client `sessionStorage` context tracking.
- **Alternative Considered**: Multi-session picker per ticker (`stockpicker-{TICKER}-{uuid}`) or per-date session IDs (`stockpicker-{TICKER}-{DATE}`). Keeping one shared ticker session with automatic context re-sync on date switch lets users compare historical snapshots against today in one continuous thread.

### 4. Toggleable Context Sections Mapped 1-to-1 with Master Report
- **Decision**: Define 6 explicit section keys (`synthesis`, `core`, `smart_money`, `retail`, `options`, `valuation_news`). The backend serializes only requested keys (defaulting all available sections to checked on drawer open; disabling checkboxes for sections lacking data for that ticker). Each section is capped/summarized cleanly (e.g., top 10 inflow/outflow rows, top 5 unusual option contracts, top 5 news headlines) to keep prompt size well bounded.
- **Rationale**: Gives the user transparent control over what the agent sees and prevents context bloat on tickers with large ledgers.

### 5. Dedicated Backend Module & Reuse of Master Report Helpers
- **Decision**: Create `backend/app/agent_proxy.py` (service helpers: context serializer, session ID helper, `httpx.AsyncClient` wrapper with `120s` timeout for `/chat`, `10s` for sessions, and `5s` for `/health`) and register `/api/agent/*` routes via an `APIRouter` included in `backend/app/main.py`.
- **Rationale**: Follows simplicity-first principle, keeps `main.py` maintainable, and makes every helper directly unit-testable with `pytest`.

### 6. Markdown Rendering in Frontend Drawer
- **Decision**: Install `react-markdown` and `remark-gfm` in `frontend/package.json` and style Markdown prose elements cleanly with Tailwind utility classes inside `ResearchAgentDrawer.tsx` (without touching `globals.css`).
- **Rationale**: `agent-router`'s `research_assistant` and `financial_analyst` return structured Markdown with headings, bullet lists, tables, and external links.

## Risks / Trade-offs

- **[Synchronous Latency (15–45s per turn)]** → `agent-router` runs router orchestration, Google web search workers, and a post-turn summarizer sequentially. Mitigation: Set backend `httpx` read timeout to `120s`, display an elapsed-seconds thinking indicator in the drawer, and prevent duplicate submits while a turn is in flight.
- **[`agent-router` Offline or Unreachable]** → Local Docker service may be stopped. Mitigation: Probe `GET /api/agent/health` when opening the drawer; surface a clear non-blocking status banner (`Offline — start agent-router on :8001`) and return clean `503` JSON errors on chat attempts rather than unhandled 500s.
- **[Per-Turn Context Token Usage]** → Sending full ticker intelligence on every turn would waste input tokens. Mitigation: Compact serialization caps (top N rows/headlines), ephemeral system-prompt injection (never stored in `chat_messages`), and `sessionStorage` signature tracking so context is only sent on turn 1, checkbox changes, or date switches.
- **[Historical Date Drift]** → A user may open a historical report (`?date=2026-11-01`) and ask about live news. Mitigation: Explicitly stamp both the report snapshot date and a note in the context header so the agent distinguishes historical snapshot metrics from live web search results.

