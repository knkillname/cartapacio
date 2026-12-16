# Spec Delta

## MODIFIED Requirements

### Requirement: Toggleable LaTeX math capability
The `math` capability MUST be registered enabled by default, appear in Preferences as `LaTeX Math` with a description of inline `$...$` and display `$$...$$` formulas, and enable formula parsing and rendering in Read view only while enabled.

#### Scenario: Enabled math renders in Read view
- **WHEN** the `math` capability is enabled and the open page contains inline or display math
- **THEN** Read view renders those formulas as typeset math instead of raw delimiters

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `math` capability resolves active and its Preferences switch is on

#### Scenario: Disabled math stays literal
- **WHEN** the `math` capability is disabled and the open page contains `$x^2$` and `$$\\sum_i i$$`
- **THEN** Read view displays the formula source as ordinary Markdown text without typesetting it

#### Scenario: Toggling math updates the open page
- **WHEN** the user enables or disables the `math` capability while a page is open in Read view
- **THEN** Read view re-renders the open page with or without typeset formulas without restarting or modifying the note
