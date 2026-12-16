# Spec Delta

## MODIFIED Requirements

### Requirement: Task list preview
The preview MUST render task list items with visually distinct checked and unchecked checkbox shapes while the editor keeps the raw Markdown checkbox syntax, and MUST NOT rely on color alone to distinguish task states. Pending markers MUST use a cross shape and completed markers a check shape, styled with colorblind-safe red and green semantic colors in normal light and dark styles that flatten to foreground ink in high-contrast mode.

#### Scenario: Task list rendering
- **WHEN** the preview displays pending and done task list items
- **THEN** pending items appear with a red `☒` cross marker and done items with a green `☑` check marker on the active Read-view background, while the editor still shows `[ ]` and `[x]` text

#### Scenario: High contrast preserves task shapes
- **WHEN** high-contrast mode is enabled while the preview displays pending and done task list items
- **THEN** both marker colors flatten to the system foreground while the cross and check shapes remain distinct without relying on color alone
