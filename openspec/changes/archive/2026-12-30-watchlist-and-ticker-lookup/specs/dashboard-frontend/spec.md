## ADDED Requirements

### Requirement: Display Personal Watchlist Management Page
The frontend SHALL provide a dedicated `/watchlist` page displaying all pinned watchlist tickers with latest intelligence summaries, inline notes/tags editing, refresh actions, and direct links to each ticker's Unified Master Report.

#### Scenario: View watchlist items
- **WHEN** a user navigates to `/watchlist`
- **THEN** they see each watched ticker with its company name, latest price, Core Intel risk badge, recent Form 4 / Congress trade counts, last researched timestamp, editable notes/tags, a "Refresh" button, and a "Remove" button.

#### Scenario: Add ticker directly from watchlist page
- **WHEN** a user enters a valid ticker symbol and optional notes/tags on `/watchlist` and submits
- **THEN** the ticker is added via `POST /api/watchlist` and appears immediately in the list.

#### Scenario: Empty watchlist state
- **WHEN** no tickers are on the watchlist
- **THEN** `/watchlist` displays a helpful empty state explaining how to add tickers from the page or star any ticker report.

### Requirement: Navbar Ticker Lookup Search and Watchlist Navigation
The shared `Navbar` component SHALL include a link to `/watchlist` and a compact ticker search input that routes to `/report/{TICKER}`.

#### Scenario: Search jumps to ticker report
- **WHEN** a user types a ticker symbol (e.g. `cost`) into the Navbar search input and presses Enter
- **THEN** the router navigates to `/report/COST`.

### Requirement: Report Watchlist Toggle, Cold-Ticker Lookup, and Refresh
The Unified Master Report (`/report/[ticker]`) SHALL provide a Watchlist star toggle, a manual "Refresh Research" action, and an on-demand lookup prompt when no report exists yet for the requested ticker.

#### Scenario: Cold ticker prompts on-demand research
- **WHEN** a user navigates to `/report/{TICKER}` and `/api/master/report/{TICKER}` returns 404
- **THEN** the page renders an empty-state card with a "Run Deep Research" button that calls `POST /api/lookup/{TICKER}` (showing a loading state while running) and loads the report upon completion.

#### Scenario: Star/unstar ticker on report page
- **WHEN** a user clicks the Watchlist `★` toggle button on `/report/{TICKER}`
- **THEN** the UI calls `POST /api/watchlist` or `DELETE /api/watchlist/{TICKER}` and updates the toggle state immediately.

#### Scenario: Force refresh existing report
- **WHEN** a user clicks "Refresh Research" on `/report/{TICKER}`
- **THEN** the UI calls `POST /api/lookup/{TICKER}?force_refresh=true` and reloads the report data upon completion.

### Requirement: Watched Indicator on Discovery Feeds
Discovery feeds (`/`, `/smart-money`, and `/synthesis`) SHALL display a subtle star (`★`) indicator next to any ticker that is currently on the user's watchlist.

#### Scenario: Watched ticker in discovery feed
- **WHEN** a ticker returned on `/`, `/smart-money`, or `/synthesis` is present in `/api/watchlist`
- **THEN** its card or row renders a subtle `★` badge indicating it is already on the user's watchlist.

