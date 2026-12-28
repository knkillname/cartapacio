# Spec Delta

## MODIFIED Requirements

### Requirement: Create an untitled page
The user MUST be able to create a new page in the notebook root, in the current section through `New Page`, or inside a chosen page's subpage folder through `New Subpage`. `New Page` targets the parent/section folder of the selected or open page, or the notebook root when no page is selected. Activation MUST immediately create and open the next available untitled page in that target folder, focus its inline title field, and MUST NOT show a title dialog.

#### Scenario: Create note in the root
- **WHEN** the user activates `New Page` in the notebook root
- **THEN** the next unnamed page is created and opened, its title field is focused, and it is ready for body and title editing

#### Scenario: Create note in a section
- **WHEN** the user activates `New Page` with a nested page selected or open
- **THEN** the next unnamed page is created as a sibling in that page's section folder and opened with its title field focused

#### Scenario: New Note has no ellipsis
- **WHEN** the user inspects the `New Page` header action or `New Subpage` context item
- **THEN** its label and tooltip do not end with an ellipsis because no further confirmation dialog is shown
