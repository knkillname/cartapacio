# Spec Delta

## ADDED Requirements

### Requirement: New pages begin with a title heading
Every newly created page MUST write a leading Markdown level-one heading into its body using the page's visible title or ID as the heading text, including untitled pages created through `New Page` and `New Subpage`. Renaming or moving an existing page MUST NOT rewrite its body heading, and existing pages without a heading MUST remain unchanged until the user edits the body.

#### Scenario: Titled page creation writes a heading
- **WHEN** the application creates a page whose visible title is `My First Note!`
- **THEN** the new Markdown body begins with a level-one heading `# My First Note!` followed by a separated body

#### Scenario: Untitled page creation writes a placeholder heading
- **WHEN** the user creates an untitled page in a folder where the next placeholder is `Unnamed Page 1`
- **THEN** the new page body begins with `# Unnamed Page 1` while the YAML `title` remains empty or omitted

#### Scenario: Subpage creation writes a heading
- **WHEN** the user creates a subpage with `New Subpage`
- **THEN** the new subpage body begins with a level-one heading containing its visible placeholder title

#### Scenario: Rename leaves the body heading unchanged
- **WHEN** a page whose body begins with `# Old Title` is renamed to `New Title`
- **THEN** its filename and YAML `title` update to `New Title` while the body heading remains `# Old Title`

#### Scenario: Existing pages are not retrofitted
- **WHEN** an existing page without a body heading is opened, renamed, or moved
- **THEN** its body content is not modified to add a heading
