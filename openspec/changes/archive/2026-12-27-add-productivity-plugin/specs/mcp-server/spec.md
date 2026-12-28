# Spec Delta

## ADDED Requirements

### Requirement: Productivity workflow MCP tools
For an authorized notebook where the productivity plugin is active and its layout is valid, the server MUST expose `get_productivity_overview` and `capture_productivity_item`. Overview MUST return current inbox, next actions, projects, waiting, scheduled, someday, and review signals using shared workflow semantics; capture MUST append a raw inbox bullet atomically. It MUST NOT expose classification mutation or modify GUI preferences.

#### Scenario: Active configured notebook exposes productivity tools
- **WHEN** a client calls `get_productivity_overview` for an authorized workspace whose productivity plugin is active and configured
- **THEN** the result lists the same inbox items, next actions, projects, waiting items, scheduled commitments, someday items, and review signals as the desktop workflow for current files

#### Scenario: Capture appends an inbox bullet through MCP
- **WHEN** a client calls `capture_productivity_item` with non-empty text
- **THEN** one top-level raw bullet is atomically appended to the configured inbox, the result reports success without creating a checkbox, and conflicts leave the file unchanged

#### Scenario: Inactive or unconfigured plugin is rejected
- **WHEN** a client calls either productivity tool for a notebook where the plugin is disabled or a required path is missing, invalid, or ignored
- **THEN** the server returns a structured error and does not create or modify any file

#### Scenario: Productivity tools cannot mutate classification
- **WHEN** the MCP tool catalog is inspected
- **THEN** it contains no tool that automatically clarifies, moves, schedules, delegates, discards, or completes productivity items through an inferred classification

#### Scenario: Overview and OpenMCP stay synchronized
- **WHEN** OpenMCP description validation and catalog drift tests run
- **THEN** both productivity tools have schemas matching the runtime catalog and `openmcp.json`

### Requirement: Productivity review prompt
The server MUST expose a typed `review_productivity` prompt accepting a workspace identifier and optional language. It MUST return complete messages that reference productivity tools and resources, preserve the requested language or locale, instruct assistants to propose classifications without silently editing notes, and return structured errors for unknown workspaces or invalid arguments.

#### Scenario: Review prompt references productivity tools
- **WHEN** a client requests `review_productivity` for an authorized workspace with the plugin active
- **THEN** the returned prompt asks for a review using `get_productivity_overview` and page resources and instructs the assistant to propose inbox classifications rather than apply them

#### Scenario: Review prompt respects requested language
- **WHEN** the prompt request includes a supported language or locale
- **THEN** the prompt instructs the assistant to respond in that language while keeping stored metadata and paths unchanged

#### Scenario: Invalid review prompt input fails structurally
- **WHEN** the prompt request names an unknown workspace or omits the required workspace identifier
- **THEN** the server returns a structured MCP error without reading or modifying notebook files

#### Scenario: Reading the prompt writes nothing
- **WHEN** a client requests `review_productivity` and does not call a mutation tool
- **THEN** notebook files and GUI preferences remain unchanged
