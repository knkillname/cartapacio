# Spec Delta

## ADDED Requirements

### Requirement: Diagram typography follows Read view tokens
Rendered Mermaid diagrams MUST use the active system UI font family for diagram labels and the same active Read-view foreground, background, and semantic palette as surrounding content. Diagram typography and colors MUST refresh when the system font, text size, theme, contrast mode, or display scale changes.

#### Scenario: Diagram labels use the system UI font
- **WHEN** a Mermaid diagram is rendered in Read view
- **THEN** its labels use the active system UI font family instead of a fixed generic sans-serif family

#### Scenario: Diagram palette matches the surrounding page
- **WHEN** the application uses a light, dark, or high-contrast theme while a Mermaid diagram is open in Read view
- **THEN** the diagram background matches the active Read-view background and its text, lines, and fills use the corresponding semantic theme palette without relying on low-contrast colors

#### Scenario: Typography or theme change refreshes diagrams
- **WHEN** the system font family, text size, theme, contrast mode, or display scale changes while a page with a Mermaid diagram is open in Read view
- **THEN** the visible diagram is re-rendered with the new font family, palette, and scale without restarting the application

## MODIFIED Requirements

### Requirement: Cache Mermaid renderings
Rendered Mermaid results MUST be cached by Mermaid source, theme colors, font family, and scale so unchanged diagrams are not re-rendered on every Read view update, while edited, newly themed, or differently scaled blocks produce fresh output.

#### Scenario: Unchanged diagram reuses rendering
- **WHEN** Read view re-renders the same page with unchanged Mermaid source, theme colors, font family, and scale
- **THEN** the cached diagram result is reused instead of rendering it again

#### Scenario: Edited diagram renders fresh output
- **WHEN** the user edits a Mermaid block in Edit view and returns to Read view
- **THEN** the displayed diagram reflects the new source rather than the cached previous diagram
