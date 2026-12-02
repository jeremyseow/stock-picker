## Why

Users inspecting a ticker's Unified Master Report often want to interrogate the underlying signals, cross-check catalysts against live news, or stress-test a bull/bear thesis without manually copying data into an external chat tool. Integrating `stock-picker` with the existing `agent-router` multi-agent service (`http://localhost:8001`) via a context-aware slide-over drawer gives users on-demand, grounded follow-up research directly inside the report view.

## What Changes

- Add an optional, ephemeral `context: Optional[str] = None` field to `agent-router`'s `POST /chat` API (`ChatRequest`, `RouterDependencies`, and Router Agent system prompt) and fix `agent-router`'s `ensure_chat_session` query (`ON CONFLICT DO NOTHING`) so prior turn summaries are preserved.
- Add a configurable `AGENT_ROUTER_URL` setting (default `http://localhost:8001`) and a backend proxy module in `stock-picker/backend`.
- Add backend REST endpoints under `/api/agent/*` to check `agent-router` health, assemble toggleable ticker intelligence context from the SQLite database (respecting historical `?date=` snapshots), forward clean user messages alongside the optional `context` payload, retrieve resumable session histories, and reset sessions.
- Add a slide-over `ResearchAgentDrawer` component on the Unified Master Report (`/report/[ticker]` and `/master/[ticker]`) featuring toggleable context checkboxes mapped 1-to-1 to report sections, quick-start prompts, resumable per-ticker chat sessions, Markdown-formatted agent replies (`react-markdown` + `remark-gfm`), elapsed thinking state, and graceful offline/error handling.
- Add unit tests for context serialization and mocked `agent-router` proxy behavior, and update `README.md` with the new architecture and configuration details.

## Capabilities

### New Capabilities
- `ticker-research-agent`: Backend proxy, toggleable ticker context assembly, resumable session management against `agent-router`, and slide-over conversational research drawer integrated into the Unified Master Report.

### Modified Capabilities
<!-- No existing spec requirements are modified; the drawer extends the Unified Master Report as an additive capability. -->

## Impact

- **Backend (`stock-picker/backend`)**: New agent proxy router/service module (reusing existing `httpx`, SQLite CRUD/master report assembly, and options queries), wired into `backend/app/main.py`; new unit tests under `backend/tests/`.
- **Frontend (`stock-picker/frontend`)**: New `ResearchAgentDrawer` component mounted in `frontend/src/app/report/[ticker]/page.tsx`; adds `react-markdown` and `remark-gfm` dependencies to `frontend/package.json`.
- **External Service (`agent-router`)**: Consumed over HTTP (`POST /chat`, `GET /chat/sessions/{session_id}`, `DELETE /chat/sessions/{session_id}`, `GET /health`), with a backward-compatible optional `context: Optional[str] = None` field added to `ChatRequest`/`RouterDependencies`/system prompt and `ensure_chat_session` fixed (`ON CONFLICT DO NOTHING`) to preserve summaries across turns.
- **Documentation**: `README.md` updated with architecture diagram, environment variable (`AGENT_ROUTER_URL`), and usage notes.

