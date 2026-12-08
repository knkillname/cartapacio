# categories Specification

## Purpose

Let readers browse pages by the categories already present in front matter,
while keeping names, ordering, and empty states deterministic.

## Requirements

### Requirement: Category index

The application SHALL build a category index from every supported page's
`categories` metadata. Grouping SHALL ignore case, surrounding whitespace, and
repeated internal whitespace. Each group SHALL expose one display spelling, the
pages that belong to it, and its page count.

#### Scenario: Grouping names case-insensitively

- **WHEN** one page declares `Science` and another declares `science`
- **THEN** both pages belong to one category group

#### Scenario: Keeping a stable spelling

- **WHEN** a group has more than one spelling
- **THEN** the spelling from the alphabetically first page slug is displayed

#### Scenario: Listing pages deterministically

- **WHEN** a category contains several pages
- **THEN** its pages are ordered by slug and the category list is ordered by
  display name

#### Scenario: Listing a page's categories

- **WHEN** a page belongs to several categories
- **THEN** the index returns each of its categories once, in category order

### Requirement: Category preservation and updates

The category index SHALL group duplicate claims from one page once. A page with
no categories SHALL add no empty group. The index SHALL update after an autosave,
a move, a delete, or an external reload without requiring a full rescan when the
page object is replaced in place.

#### Scenario: Updating after an edit

- **WHEN** a page's `categories` value changes from `Science` to `History`
- **THEN** the page leaves `Science`, joins `History`, and stale groups disappear

#### Scenario: Removing the last page

- **WHEN** the last page leaves a category
- **THEN** that category no longer appears in the category list

#### Scenario: Removing a page

- **WHEN** a page is deleted or moved
- **THEN** the rebuilt index no longer lists it under its old category

### Requirement: Category chips and page footer

Page Information SHALL show the page's categories as clickable chips. The
rendered page SHALL show a compact category footer with the same chips when the
page has categories. Activating a chip SHALL open the category view through
standard application navigation. A page without categories SHALL show no footer.

#### Scenario: Showing Page Information chips

- **WHEN** Page Information opens for a page with categories
- **THEN** each category appears as a chip that opens its category view

#### Scenario: Showing the page footer

- **WHEN** a categorized page is rendered
- **THEN** a compact footer lists its category chips

#### Scenario: Hiding an empty footer

- **WHEN** a page has no categories
- **THEN** the preview shows no category footer

### Requirement: Category browser

The application SHALL provide a category browser reachable from the primary
menu. The browser SHALL list categories with their page counts and SHALL show a
per-category page list. Activating a page SHALL open it with the existing page
navigation. The browser SHALL NOT create files in the vault.

#### Scenario: Browsing a category

- **WHEN** the reader chooses a category in the browser
- **THEN** the browser lists that category's pages

#### Scenario: Opening a category page

- **WHEN** the reader activates a page in the category list
- **THEN** the application opens that page

#### Scenario: Empty vault

- **WHEN** no page has a category
- **THEN** the browser shows an explicit empty state

### Requirement: Search category filter

The search results SHALL offer a category filter when at least one category
exists. Choosing a category SHALL restrict the current results to pages in that
category, and choosing all categories SHALL restore the full result set.

#### Scenario: Filtering search results

- **WHEN** a search matches two pages and only one is in the selected category
- **THEN** the results list shows only the categorized page

#### Scenario: Restoring all results

- **WHEN** the reader selects all categories again
- **THEN** every search match returns

#### Scenario: Hiding an empty filter

- **WHEN** the vault has no categories
- **THEN** the search surface hides the category filter

### Requirement: Standard navigation and source preservation

Category chips, category rows, and category page rows SHALL use the existing
window navigation path. Reading categories SHALL NOT rewrite page source or
create files in the vault.

#### Scenario: Opening a category page

- **WHEN** the reader activates a page from a category view
- **THEN** the page opens as if it were chosen in the sidebar

#### Scenario: Keeping the vault clean

- **WHEN** the category browser is opened and closed
- **THEN** the vault contents are unchanged
