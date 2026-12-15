# Spec Delta

## MODIFIED Requirements

### Requirement: Derive safe note file names
A non-empty page title MUST be derived into a filename slug using lowercase Unicode alphanumeric characters joined by single hyphens, dropping punctuation and path separators, with `note` as the base name when no usable characters remain. Renaming a page MUST keep its current parent and apply the same slug to its content file stem and same-named page folder.

#### Scenario: Title becomes slug filename
- **WHEN** a page titled `My First Note!` is created or renamed
- **THEN** its content file is named `my-first-note.md` and its YAML `title` keeps `My First Note!`

#### Scenario: Rename updates page folder
- **WHEN** a page titled `My First Note!` with subpages is renamed
- **THEN** its same-named subpage folder is also renamed to `my-first-note/`

#### Scenario: Title without usable characters
- **WHEN** a non-empty page title contains only punctuation or path separators
- **THEN** the slug base falls back to `note` and cannot escape the notebook folder

### Requirement: Sidebar page context menu
The sidebar MUST open a context menu for every page row from secondary click or the keyboard Menu key / `Shift+F10`, containing `New Note in Folder`, `Rename…`, `Move…`, `Properties`, and `Delete`. Actions MUST target that page or its subtree and reuse pending-save flushing, validation, undo toast, feedback, and sidebar refresh.

#### Scenario: Secondary click opens page menu
- **WHEN** the user secondary-clicks a page row in the sidebar
- **THEN** a context menu anchored to that row opens with `New Note in Folder`, `Rename…`, `Move…`, `Properties`, and `Delete` targeting that page

#### Scenario: Keyboard opens page menu
- **WHEN** a page row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same context menu opens and is operable with arrow keys, Return, and Esc

#### Scenario: Implicit directory page supports page actions
- **WHEN** the user opens the context menu on an implicit directory page
- **THEN** all page actions are available and Rename, Move, Properties, and Delete operate on that directory-backed page subtree

#### Scenario: Create subpage from page context menu
- **WHEN** the user chooses `New Note in Folder` on a page
- **THEN** the next unnamed page is created inside that page's subpage folder and opened without changing the target to another selected sidebar row

#### Scenario: Context action targets clicked page
- **WHEN** the user opens the context menu on a page that is not the currently open page and chooses an action
- **THEN** the action applies to that page or subtree without changing the open editor content, except when deleting the open page or a pending save must flush first, and Properties opens for the clicked page without switching pages

#### Scenario: Page context action respects unsaved changes
- **WHEN** the open page has pending autosave changes and the user chooses an action that needs a dialog from a page context menu, including Properties
- **THEN** pending changes flush before the action dialog opens and no Save / Discard / Cancel dialog is shown

### Requirement: Rename a note
The user MUST be able to rename an open page by committing its inline title field or rename another page through the sidebar `Rename…` dialog. Rename MUST rename the `.md` file and same-named page folder when present together in the same parent, update YAML `title`, preserve body, subpages, and other metadata, and reject collisions or partial overwrites.

#### Scenario: Rename succeeds
- **WHEN** the user commits a new title for an open page or confirms a new title in the sidebar rename dialog
- **THEN** the page content file is renamed in place, its sidebar entry shows the new title, and its body and other metadata stay unchanged

#### Scenario: Rename keeps subpages attached
- **WHEN** a page with subpages is renamed
- **THEN** its page folder is renamed with the page and all subpages remain nested under it

#### Scenario: Rename implicit directory page
- **WHEN** the user renames a page backed only by a directory
- **THEN** its page folder is renamed and it remains an implicit page without a `.md` file

#### Scenario: Open descendant follows page rename
- **WHEN** a subpage of the renamed page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a page with the resulting file or folder name already exists in the parent folder
- **THEN** no file or folder is overwritten, an inline error appears in the inline title field or active dialog, and the original page stays unchanged

### Requirement: HIG action dialogs
New Folder, sidebar Rename, and Move MUST use modal action dialogs with a heading, Cancel before the affirmative button, a specific affirmative label, initial keyboard focus on the first control, Esc cancelling, and Return activating the affirmative action unless it is destructive.

#### Scenario: Dialog button order and keyboard behavior
- **WHEN** a New Folder, Rename, or Move dialog is open
- **THEN** Cancel appears before the affirmative button, the first control has focus, Esc cancels without changing files, and Return performs the affirmative action

#### Scenario: Inline validation stays in the dialog
- **WHEN** creating a folder, renaming a note from the sidebar, or moving a note produces a validation or collision error
- **THEN** an inline error appears in that dialog without stacking another dialog, the dialog stays open, and no file is overwritten

#### Scenario: Move folder selection
- **WHEN** the Move dialog opens
- **THEN** notebook folders including the root are listed for selection and keyboard navigation

### Requirement: Accessible note management actions
New Note MUST be a leading header bar action with accessible name, header-capitalized tooltip without an ellipsis, and `Ctrl+N`; `Move…`, `Properties`, and `Delete` MUST be available in a secondary page menu in the header bar with accessible names, tooltips, and ellipses only where further input is required. The page menu MUST work for open content pages and opened implicit directory pages.

#### Scenario: New Note shortcut and control
- **WHEN** the user presses `Ctrl+N` or inspects the leading header bar controls
- **THEN** the next unnamed page is created and opened immediately, and the control has an accessible name and tooltip without an ellipsis

#### Scenario: Secondary note menu
- **WHEN** a content page or implicit directory page is open
- **THEN** the header bar shows a Note Menu button with accessible name and tooltip containing `Move…`, `Properties`, and `Delete`

## ADDED Requirements

### Requirement: Create an untitled page
The user MUST be able to create a new page in the notebook root or inside a chosen page's subpage folder. Activation MUST immediately create and open the next available untitled page in that target folder, focus its inline title field, and MUST NOT show a title dialog.

#### Scenario: Create note in the root
- **WHEN** the user activates `New Note` in the notebook root
- **THEN** the next unnamed page is created and opened, its title field is focused, and it is ready for body and title editing

#### Scenario: Create note in a section
- **WHEN** the user activates `New Note` with a page selected or open
- **THEN** the new unnamed page is created inside that page's subpage folder

#### Scenario: New Note has no ellipsis
- **WHEN** the user inspects the `New Note` header action or `New Note in Folder` context item
- **THEN** its label and tooltip do not end with an ellipsis because no further confirmation dialog is shown

### Requirement: Untitled placeholder pages
The application MUST allocate the next untitled page per parent folder using the lowest positive integer whose slug base `unnamed-page-N` is unused by both content files and page folders, display it as `Unnamed Page N`, and keep the placeholder out of YAML `title` unless the user explicitly types it.

#### Scenario: First untitled page in a folder
- **WHEN** the user creates an untitled page in an empty folder
- **THEN** its page base is `unnamed-page-1`, its display title and title placeholder are `Unnamed Page 1`, and its YAML `title` is empty or omitted

#### Scenario: Next untitled page increments
- **WHEN** the user creates another untitled page in the same folder while `unnamed-page-1` exists
- **THEN** its page base is `unnamed-page-2` and its display title and placeholder are `Unnamed Page 2`

#### Scenario: Collision with folder or file is avoided
- **WHEN** a page folder or content file named `unnamed-page-2` already exists
- **THEN** the next untitled page skips that number and uses the lowest unused integer

#### Scenario: Lowest free number is reused
- **WHEN** an `unnamed-page-N` page has been removed and a new untitled page is created in that folder
- **THEN** the lowest free positive integer is allocated without reusing an existing page base

#### Scenario: Clearing a title uses placeholder
- **WHEN** the user clears an existing page's title and commits the empty title
- **THEN** the page is renamed to the next available `unnamed-page-N` base and its display title becomes the matching `Unnamed Page N`

## REMOVED Requirements

### Requirement: Create a note
**Reason**: New Note immediately creates the next untitled page with no title dialog; the old titled creation flow and inline collision rejection are replaced by the untitled creation requirement.
**Migration**: Use `New Note` or `New Note in Folder` to create an untitled page, then edit its inline title to rename it.

### Requirement: Create nested folders from note titles
**Reason**: New Note no longer opens a title dialog, and inline page titles always rename within the page's current parent instead of creating nested folders.
**Migration**: Create the destination folder with `New Folder…`, then use `New Note` or `New Note in Folder` inside it.
