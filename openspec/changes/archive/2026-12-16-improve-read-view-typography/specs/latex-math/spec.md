# Spec Delta

## ADDED Requirements

### Requirement: Math typography follows Read view tokens
Rendered math MUST use the same active Read-view foreground and background palette as surrounding text, and inline and display formulas MUST scale relative to the Read-view body typography so inline formulas align with the surrounding line while display formulas use a clear block-level scale. Formula rendering MUST refresh when the effective typography size or theme palette changes.

#### Scenario: Inline formula matches surrounding body text
- **WHEN** a paragraph contains text before and after an inline formula
- **THEN** the formula renders at the Read-view body typographic scale with a baseline aligned to the surrounding text rather than a fixed independent pixel size

#### Scenario: Display formula follows document scale
- **WHEN** a page contains a display formula between paragraphs
- **THEN** the formula uses the document display scale, remains centered within the reading column, and stays constrained to the readable content width

#### Scenario: Typography or palette change refreshes formulas
- **WHEN** the system text size, theme palette, or contrast mode changes while a page with formulas is open in Read view
- **THEN** visible formulas refresh with the new typography scale and theme colors without restarting the application

#### Scenario: Formula background assumption follows the active theme
- **WHEN** the active theme uses a background color different from the previous hard-coded light or dark page assumption
- **THEN** rendered formulas and their surrounding context use the active theme foreground and background palette consistently

## MODIFIED Requirements

### Requirement: Cache math renderings
Formula rendering results MUST be cached by TeX source, display mode, theme foreground, effective formula typography size, and scale so unchanged formulas are not re-typeset on every Read view update, while edited, newly themed, or differently scaled formulas produce fresh output.

#### Scenario: Unchanged formula reuses rendering
- **WHEN** Read view re-renders the same page with unchanged math source, theme color, effective typography size, and scale
- **THEN** the cached formula result is reused instead of typesetting it again

#### Scenario: Edited formula renders fresh output
- **WHEN** the user edits a formula in Edit view and returns to Read view
- **THEN** the rendered formula reflects the new TeX source rather than the cached previous formula
