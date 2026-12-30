## ADDED Requirements

### Requirement: Raw-Only Smart Money Context Availability in Drawer
The Unified Master Report's `ResearchAgentDrawer` SHALL enable the `Smart Money & Gov` context checkbox whenever raw Form 4 or Congressional disclosure records exist for the ticker (`inflow_ledger` or `outflow_ledger` non-empty), even when no full LLM `SmartMoneyReport` overlay exists.

#### Scenario: Watchlist or lookup ticker with raw Form 4 data
- **WHEN** a user opens `ResearchAgentDrawer` on `/report/{TICKER}` for a ticker that has no `SynthesisReport` and no `SmartMoneyReport`, but has Form 4 or Congressional entries in `inflow_ledger` or `outflow_ledger`
- **THEN** the `Smart Money & Gov` checkbox is enabled in the Context Selector and selecting it injects those raw disclosures into `agent-router`'s context.

