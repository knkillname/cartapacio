# Spec Delta

## MODIFIED Requirements

### Requirement: Adaptive reading page width
The Read view page and reading column MUST normally keep a comfortable reading measure, but MUST expand intelligently up to the available window width when the page contains wide embedded content such as a pipe table that needs more room. When the window is narrower than that content requirement, the page MUST fit the window and wide tables MUST scroll horizontally. The adaptive width MUST recalculate when content or window size changes and reset to the default while outside Read view.

#### Scenario: Wide table expands the page within the window
- **WHEN** a Read-view page contains a wide table whose natural columns need more room than the default reading measure and the window is wide enough
- **THEN** the page and reading column expand enough to show the complete table without horizontal scrolling while keeping normal margins and surrounding content usable

#### Scenario: Ordinary prose keeps the default reading measure
- **WHEN** a Read-view page contains only ordinary prose or narrow content that fits the default measure
- **THEN** the page and reading column keep the comfortable default widths instead of stretching across the window

#### Scenario: Narrow window falls back to horizontal table scrolling
- **WHEN** the window is narrower than the width required by a wide table
- **THEN** the page fits the available window width and the table scrolls horizontally within the reading area without page overflow or mid-word breaks

#### Scenario: Leaving Read view restores the default page width
- **WHEN** the user switches to Edit, Resources, or Tasks and later returns to Read view
- **THEN** the page width resets to the default while away and recalculates from the current page content on return
