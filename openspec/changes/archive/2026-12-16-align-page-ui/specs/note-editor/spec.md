# Spec Delta

## MODIFIED Requirements

### Requirement: New pages open in Edit mode
Creating a new page or opening an implicit directory draft MUST open the page in Edit view. `New Page` MUST focus its inline title field.

#### Scenario: New note opens in Edit
- **WHEN** the user activates `New Page`
- **THEN** the new unnamed page opens in Edit view with its title field focused

#### Scenario: New folder draft opens in Edit
- **WHEN** the user opens an implicit directory page
- **THEN** the page opens in Edit view as an editable draft without creating a `.md` file
