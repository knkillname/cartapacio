# note-management Specification

## Purpose
Creates, renames, moves, and deletes notes inside a notebook while keeping note files, metadata, and the HIG interface consistent and safe.

## Requirements
### Requirement: Derive safe note file names
The filename stem MUST be the single source of truth for a page's display title, humanized as specified in scenarios. A non-empty title input MUST derive an escaped lowercase-hyphen filename slug for the content file stem and same-named page folder, keeping the current parent and falling back to `note` when empty.

#### Scenario: Title becomes slug filename
- **WHEN** a page titled `My First Note!` is created or renamed
- **THEN** its content file is named `my-first-note.md` and its displayed title is derived from that stem as `My first note`

#### Scenario: Display title comes from filename stem
- **WHEN** a notebook contains files whose stems are `Relaciones`, `Mapa_de_personalidad`, and `preferences-and-plugins`
- **THEN** their displayed titles are `Relaciones`, `Mapa de personalidad`, and `Preferences and plugins` regardless of any legacy YAML `title` value

#### Scenario: Rename updates page folder
- **WHEN** a page titled `My First Note!` with subpages is renamed
- **THEN** its same-named subpage folder is also renamed to `my-first-note/`

#### Scenario: Title without usable characters
- **WHEN** a non-empty page title contains only punctuation or path separators
- **THEN** the slug base falls back to `note` and cannot escape the notebook folder

### Requirement: Sidebar page context menu
The sidebar MUST open a context menu for every page row from secondary click or the keyboard Menu key / `Shift+F10`, containing `New Subpage`, `Rename…`, `Move…`, `Properties`, and `Delete`. Actions MUST target that page or its subtree and reuse pending-save saving, validation, undo toast, feedback, and sidebar refresh.

#### Scenario: Secondary click opens page menu
- **WHEN** the user secondary-clicks a page row in the sidebar
- **THEN** a context menu anchored to that row opens with `New Subpage`, `Rename…`, `Move…`, `Properties`, and `Delete` targeting that page

#### Scenario: Keyboard opens page menu
- **WHEN** a page row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same context menu opens and is operable with arrow keys, Return, and Esc

#### Scenario: Implicit directory page supports page actions
- **WHEN** the user opens the context menu on a pending page directory
- **THEN** all page actions are available and Rename, Move, Properties, and Delete operate on that directory-backed page and its subtree

#### Scenario: Create subpage from page context menu
- **WHEN** the user chooses `New Subpage` on a page
- **THEN** the next unnamed page is created inside that page's subpage folder and opened without changing the target to another selected sidebar row

#### Scenario: Context action targets clicked page
- **WHEN** the user opens the context menu on a page that is not the currently open page and chooses an action
- **THEN** the action applies to that page or subtree without changing the open editor content, except when deleting the open page or a pending save must be saved like Done first, and Properties opens for the clicked page without switching pages

#### Scenario: Page context action respects unsaved changes
- **WHEN** the open page has pending changes and the user chooses an action that needs a dialog from a page context menu, including Properties
- **THEN** pending changes are saved like Done before the action dialog opens and no Save / Discard / Cancel dialog is shown

### Requirement: Rename a note
The user MUST be able to rename an open page from the inline title field or sidebar `Rename Page` dialog. Rename MUST apply the title's escaped slug to the `.md` file and bundle folder, preserve body and non-title metadata, reject collisions, and not write YAML `title`. A slug differing from the existing base only by case MUST keep existing filename casing.

#### Scenario: Rename succeeds
- **WHEN** the user commits a new title for an open page or confirms a new title in the sidebar rename dialog
- **THEN** the page content file is renamed in place to the new escaped slug, its sidebar entry shows the title derived from the new filename, and its body and other metadata stay unchanged

#### Scenario: Rename keeps subpages attached
- **WHEN** a page with subpages and asset files is renamed
- **THEN** its bundle folder is renamed with the page and all subpages and assets remain nested under it

#### Scenario: Rename implicit directory page
- **WHEN** the user renames a pending page backed only by a directory
- **THEN** its page folder is renamed and it remains a pending page without a `.md` file

#### Scenario: Open descendant follows page rename
- **WHEN** a subpage of the renamed page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a page with the resulting file or folder name already exists in the parent folder
- **THEN** no file or folder is overwritten, an inline error appears in the inline title field or active dialog, and the original page stays unchanged

#### Scenario: Case-only slug keeps existing filename casing
- **WHEN** a page base is `Pending` and a committed title produces the escaped slug `pending`
- **THEN** no rename occurs, the page keeps `Pending` as its base and filename, and its display title remains `Pending`

### Requirement: Move a note
The user MUST be able to move a page through the `Move Page` dialog to another page's subpage folder or the notebook root while preserving its content, subpages, and assets. The application MUST move the `.md` content file when present and the same-named bundle folder when present together, reject collisions, same-location moves, and moves into the page's own descendant.

#### Scenario: Move succeeds
- **WHEN** the user chooses a different notebook folder for a leaf page
- **THEN** the `.md` file moves to that folder and appears under its parent page or root in the sidebar

#### Scenario: Move keeps subpages together
- **WHEN** a page with subpages and assets is moved into another page's folder
- **THEN** its content file and bundle folder move together and its subpages and assets appear nested under it at the destination

#### Scenario: Open descendant follows page move
- **WHEN** a subpage of the moved page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Move collision is rejected
- **WHEN** the destination folder already contains a page with the same file or folder name
- **THEN** no file or folder is overwritten, an inline error is shown in the active dialog, and the original page stays unchanged

#### Scenario: Move into descendant is rejected
- **WHEN** the user chooses the page itself or one of its subpages as the destination for a move
- **THEN** the move is rejected inline and no file or folder is changed

### Requirement: Delete a note with undo
The user MUST be able to delete a page immediately. With the notebook's `trash` plugin active, the application MUST persist the page in notebook Trash and remove its content file and bundle subtree; with it inactive, files are removed without persistent Trash and Undo uses only an in-memory snapshot while the toast is visible. Both update the sidebar and show `Page deleted` with Undo restoring the subtree unchanged before the toast closes.

#### Scenario: Deleting a note offers undo
- **WHEN** the user activates Delete for a page with the `trash` plugin active
- **THEN** the page files are removed, its sidebar entry disappears, a persistent Trash entry is stored in the notebook, and a toast with a `Page deleted` message and an Undo action appears without a blocking confirmation dialog

#### Scenario: Deleting a page with subpages removes the subtree
- **WHEN** the user deletes a page that has subpages and asset files in its bundle
- **THEN** its content file and bundle folder are removed, including a pending page directory, and none of its subpages, assets, or sidebar entries remain

#### Scenario: Deleting a page closes an open descendant
- **WHEN** a subpage of the deleted page is open in the editor
- **THEN** the editor clears and the open page selection is removed

#### Scenario: Undo restores the note
- **WHEN** the user activates Undo before the deletion toast closes
- **THEN** every file and folder of the deleted page subtree, including assets, is restored at its original path with original content and metadata and its sidebar entry returns

#### Scenario: Inactive plugin deletion uses memory-only undo
- **WHEN** the `trash` plugin is inactive and the user deletes a page
- **THEN** files are removed without writing `.cartapacio/trash/`, a `Page deleted` toast appears, and Undo before the toast closes restores the complete subtree exactly

#### Scenario: Undo conflict or failure
- **WHEN** the original path is occupied or restoring the page fails
- **THEN** error feedback is shown and the page stays deleted without overwriting another file

#### Scenario: Toast closes without undo
- **WHEN** the deletion toast expires or is dismissed without activating Undo
- **THEN** the page remains deleted

#### Scenario: Toast closes without undo with active plugin
- **WHEN** the `trash` plugin is active and the deletion toast expires or is dismissed without activating Undo
- **THEN** the page remains deleted and its persistent Trash entry remains listed and restorable

#### Scenario: Toast closes without undo with inactive plugin
- **WHEN** the `trash` plugin is inactive and the deletion toast expires or is dismissed without activating Undo
- **THEN** the in-memory snapshot is discarded, the page remains permanently deleted, and no Trash entry exists

### Requirement: HIG action dialogs
Sidebar Rename and Move MUST use modal action dialogs with headings `Rename Page` and `Move Page`, Cancel before the affirmative button, a specific affirmative label, initial keyboard focus on the first control, Esc cancelling, and Return activating the affirmative action unless it is destructive.

#### Scenario: Dialog button order and keyboard behavior
- **WHEN** a Rename Page or Move Page dialog is open
- **THEN** Cancel appears before the affirmative button, the first control has focus, Esc cancels without changing files, and Return performs the affirmative action

#### Scenario: Inline validation stays in the dialog
- **WHEN** renaming a page from the sidebar or moving a page produces a validation or collision error
- **THEN** an inline error appears in that dialog without stacking another dialog, the dialog stays open, and no file is overwritten

#### Scenario: Move folder selection
- **WHEN** the Move Page dialog opens
- **THEN** the notebook root and all pages are listed as destination locations for selection and keyboard navigation

### Requirement: Accessible note management actions
New Page MUST be a leading header bar action with accessible name, header-capitalized tooltip without an ellipsis, and `Ctrl+N`; `Move…`, `Properties`, and `Delete` MUST be available in a secondary `Page Menu` in the header bar with accessible names, tooltips, and ellipses only where further input is required. The Page Menu MUST work for open content pages and opened implicit directory pages.

#### Scenario: New Note shortcut and control
- **WHEN** the user presses `Ctrl+N` or inspects the leading header bar controls
- **THEN** the next unnamed page is created and opened immediately, and the control has the accessible name and tooltip `New Page` without an ellipsis

#### Scenario: Secondary note menu
- **WHEN** a content page or implicit directory page is open
- **THEN** the header bar shows a Page Menu button with accessible name and tooltip containing `Move…`, `Properties`, and `Delete`

### Requirement: Management error feedback
Validation errors MUST appear inline in the active action dialog and failures outside a dialog MUST appear as a brief page-oriented toast error, while notebook entries and editor content stay consistent with disk.

#### Scenario: Failed mutation outside a dialog
- **WHEN** a page restoration or other management operation outside a dialog fails
- **THEN** a short page-oriented toast error is shown, the sidebar reflects disk state, and current editor content is not lost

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

### Requirement: Untitled placeholder pages
The application MUST allocate the next untitled page per parent folder using the lowest positive integer whose slug base `unnamed-page-N` is unused by both content files and page folders, display it as `Unnamed Page N`, and stop writing or relying on a YAML `title` field.

#### Scenario: First untitled page in a folder
- **WHEN** the user creates an untitled page in an empty folder
- **THEN** its page base is `unnamed-page-1`, its display title and title placeholder are `Unnamed Page 1`, and its front matter omits `title`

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

### Requirement: New pages begin with a title heading
Every newly created page MUST write a leading Markdown level-one heading into its body using the display title derived from its filename stem, including untitled pages created through `New Page` and `New Subpage`. Renaming or moving an existing page MUST NOT rewrite its body heading, and existing pages without a heading MUST remain unchanged until the user edits the body.

#### Scenario: Titled page creation writes a heading
- **WHEN** the application creates a page for the title `My First Note!`
- **THEN** its content file is `my-first-note.md` and the new Markdown body begins with the derived heading `# My first note` followed by a separated body

#### Scenario: Untitled page creation writes a placeholder heading
- **WHEN** the user creates an untitled page in a folder where the next placeholder is `Unnamed Page 1`
- **THEN** the new page body begins with `# Unnamed Page 1` and its front matter omits `title`

#### Scenario: Subpage creation writes a heading
- **WHEN** the user creates a subpage with `New Subpage`
- **THEN** the new subpage body begins with a level-one heading containing the display title derived from its placeholder filename stem

#### Scenario: Rename leaves the body heading unchanged
- **WHEN** a page whose body begins with `# Old Title` is renamed to `New Title`
- **THEN** its filename updates to `new-title.md` while the body heading remains `# Old Title`

#### Scenario: Existing pages are not retrofitted
- **WHEN** an existing page without a body heading is opened, renamed, or moved
- **THEN** its body content is not modified to add a heading
