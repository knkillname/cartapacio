# Spec Delta

## ADDED Requirements

### Requirement: Broken link theme colors
Automatic and every named color theme MUST define a contrast-checked broken-link semantic color distinct from the available link color for broken and pending links in Read view. Broken links MUST carry a non-color underline cue that remains distinct in high contrast and chosen themes remain able to distinguish available from broken links.

#### Scenario: Named themes keep broken link contrast
- **WHEN** any named color theme renders available and broken links in Read view
- **THEN** broken links use a contrast-checked color distinct from the available link color and keep a non-color underline cue

#### Scenario: Automatic style uses a distinct broken role
- **WHEN** Automatic renders available and broken links in light or dark style
- **THEN** broken links use a colorblind-safe semantic broken color distinct from available links and keep a non-color cue

#### Scenario: High contrast preserves the broken link cue
- **WHEN** high-contrast mode is enabled with available and broken links in Read view
- **THEN** broken link decoration collapses to the system foreground while the distinct non-color underline cue remains visible
