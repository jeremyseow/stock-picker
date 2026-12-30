# ticker-research-agent Specification

## Purpose

Enables users viewing a ticker's Unified Master Report to converse with the external `agent-router` multi-agent research service through a backend proxy in `stock-picker`, using toggleable ticker intelligence context and resumable per-ticker chat sessions.

## Requirements

### Requirement: Configurable Agent Router Proxy Health Check
The backend SHALL expose `GET /api/agent/health` to verify connectivity to the configured `AGENT_ROUTER_URL` service (defaulting to `http://localhost:8001`).

#### Scenario: Agent Router is reachable
- **WHEN** a client requests `GET /api/agent/health` and the upstream `agent-router` service responds with HTTP 200 on `/health`
- **THEN** the backend returns HTTP 200 with `{ "available": true, "url": "<configured_url>" }`.

#### Scenario: Agent Router is unreachable
- **WHEN** a client requests `GET /api/agent/health` and the upstream `agent-router` service is down or times out
- **THEN** the backend returns HTTP 200 with `{ "available": false, "error": "<reason>" }` without throwing an unhandled server error.

### Requirement: Toggleable Ticker Context Assembly and Chat Forwarding
The backend SHALL expose `POST /api/agent/chat` accepting a ticker symbol, user message, list of selected context section keys (`synthesis`, `core`, `smart_money`, `retail`, `options`, `valuation_news`), optional historical `date` (`YYYY-MM-DD`), and an `include_context` flag, and SHALL forward the turn to `agent-router`'s `POST /chat` using the deterministic session ID `stockpicker-{TICKER}`.

#### Scenario: Chat turn with selected context sections
- **WHEN** a client submits `POST /api/agent/chat` with `include_context: true` and a subset of `context_sections` (e.g., `["smart_money", "options"]`)
- **THEN** the backend loads only the matching intelligence records for that ticker (and optional snapshot `date`), forwards the clean user `message` along with the serialized `context` field to `agent-router` under session `stockpicker-{TICKER}`, and returns `{ "response": "<markdown>", "session_id": "stockpicker-{TICKER}", "agent_used": "<agent>", "context_injected": true, "sections_included": [...] }`.

#### Scenario: Follow-up chat turn without context re-injection
- **WHEN** a client submits `POST /api/agent/chat` with `include_context: false`
- **THEN** the backend forwards the user message directly to `agent-router` under session `stockpicker-{TICKER}` without re-appending the ticker context block, relying on `agent-router`'s existing session memory.

#### Scenario: Historical snapshot date awareness
- **WHEN** a client submits `POST /api/agent/chat` with `include_context: true` and `date: "2026-11-01"`
- **THEN** the backend queries the ticker's records for `2026-11-01` and stamps the snapshot date inside the injected context block.

#### Scenario: Upstream service unavailable or timeout during chat
- **WHEN** `agent-router` cannot be reached or exceeds the request timeout during `POST /api/agent/chat`
- **THEN** the backend returns HTTP 503 (for connection failure) or HTTP 504 (for timeout) with a clear error detail message.

### Requirement: Resumable Per-Ticker Session History
The backend SHALL expose `GET /api/agent/sessions/{ticker}` and `DELETE /api/agent/sessions/{ticker}` to retrieve and reset the resumable conversation for `stockpicker-{TICKER}` stored in `agent-router`.

#### Scenario: Reload existing conversation cleanly
- **WHEN** a client requests `GET /api/agent/sessions/{ticker}` for a ticker with prior turns in `agent-router`
- **THEN** the backend fetches `GET /chat/sessions/stockpicker-{TICKER}` from `agent-router` and returns the clean user and assistant message list without any raw injected context payloads.

#### Scenario: Reset ticker conversation
- **WHEN** a client requests `DELETE /api/agent/sessions/{ticker}`
- **THEN** the backend proxies `DELETE /chat/sessions/stockpicker-{TICKER}` to `agent-router` and returns `{ "status": "ok", "session_id": "stockpicker-{TICKER}" }`.

### Requirement: Unified Master Report Slide-Over Research Drawer
The frontend Unified Master Report (`/report/[ticker]` and `/master/[ticker]`) SHALL provide an "Ask Research Agent" trigger button that opens a dark-themed slide-over drawer for conversational follow-up research on the active ticker.

#### Scenario: Open drawer and resume session
- **WHEN** a user clicks the "Ask Research Agent" button on a ticker's Unified Master Report
- **THEN** a right-aligned slide-over drawer opens, checks `/api/agent/health`, loads any existing conversation from `/api/agent/sessions/{ticker}`, and displays the collapsible Context Selector pre-populated with checkboxes for the 6 report sections (`Synthesis & Archetype`, `Core & SEC Filings`, `Smart Money & Gov`, `Retail Sentiment`, `Whale Options`, `Valuation & News`), disabling any section that has no data for the ticker.

#### Scenario: Toggle context sections and ask a research question
- **WHEN** a user adjusts the context checkboxes (or switches between latest and historical `?date=` views) and sends a question (or clicks a starter prompt chip)
- **THEN** the drawer appends the user's message immediately, shows an active thinking state with elapsed time while awaiting `/api/agent/chat`, sends `include_context: true` on the first turn or whenever selected checkboxes or report snapshot date changed since the last synced turn, and renders the agent's Markdown reply (including headings, lists, links, and tables) cleanly.

#### Scenario: Reset conversation from drawer
- **WHEN** a user clicks the "Reset Chat" action inside the drawer
- **THEN** the drawer calls `DELETE /api/agent/sessions/{ticker}`, clears the displayed messages, and marks context as needing re-injection on the next message.

#### Scenario: Agent Router offline feedback
- **WHEN** `/api/agent/health` reports `available: false` or a chat request returns 503/504
- **THEN** the drawer displays a clear inline offline/error banner explaining that `agent-router` is unreachable without crashing or obscuring the underlying Master Report.

### Requirement: Raw-Only Smart Money Context Availability in Drawer
The Unified Master Report's `ResearchAgentDrawer` SHALL enable the `Smart Money & Gov` context checkbox whenever raw Form 4 or Congressional disclosure records exist for the ticker (`inflow_ledger` or `outflow_ledger` non-empty), even when no full LLM `SmartMoneyReport` overlay exists.

#### Scenario: Watchlist or lookup ticker with raw Form 4 data
- **WHEN** a user opens `ResearchAgentDrawer` on `/report/{TICKER}` for a ticker that has no `SynthesisReport` and no `SmartMoneyReport`, but has Form 4 or Congressional entries in `inflow_ledger` or `outflow_ledger`
- **THEN** the `Smart Money & Gov` checkbox is enabled in the Context Selector and selecting it injects those raw disclosures into `agent-router`'s context.

