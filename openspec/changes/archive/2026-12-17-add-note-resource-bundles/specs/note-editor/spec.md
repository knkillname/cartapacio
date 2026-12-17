# Spec Delta

## ADDED Requirements

### Requirement: Open pending and missing-link drafts
An intermediate directory containing pages (pending page) MUST open in Edit view as an editable draft with the directory name as its title and an empty body. A relative link to a missing `.md` page MUST open an equivalent draft titled from the link label or destination stem. Opening either draft MUST NOT create any `.md` file or directory.

#### Scenario: Pending page opens without creating a file
- **WHEN** the user selects a pending page backed by a directory with descendant pages but no sibling `.md` file
- **THEN** Edit view opens a draft with the directory title and no `.md` file is created

#### Scenario: Leaving an unedited pending draft creates no file
- **WHEN** the user opens a pending page and then selects another page without modifying it
- **THEN** no `.md` file is created and the other page opens in Read view

#### Scenario: Missing-link draft opens in Edit without creating a file
- **WHEN** the user activates a relative link to a missing `.md` page
- **THEN** Edit view opens a draft titled from the link label or destination stem without creating the target file

### Requirement: Display page title from metadata
The application MUST display a page's YAML `title` in the sidebar and window title when its content file has front matter, falling back to the directory name for pending pages, the link label or destination stem for missing-link drafts, and `Unnamed Page N` for pages with an empty title. Read view MUST NOT render a separate title heading or title field from this metadata; Edit view shows the resolved title in the inline title field.

#### Scenario: YAML title is displayed
- **WHEN** a page's content file has front matter with a non-empty `title`
- **THEN** the sidebar and window title show that title instead of the raw file name, and Read view adds no separate title heading above the body

#### Scenario: Pending page uses directory name
- **WHEN** a page is pending because its directory contains descendant pages and has no sibling `.md` file
- **THEN** its display title is the directory name in the sidebar and Edit view title field

#### Scenario: Missing-link draft uses link label or destination stem
- **WHEN** a missing-link draft is opened from a link whose label is `New idea` or whose destination is `new-idea.md`
- **THEN** its display title is the non-empty link label text, falling back to the destination file stem

#### Scenario: Untitled page uses placeholder
- **WHEN** a page has an empty title and its base path uses an `unnamed-page-N` placeholder
- **THEN** the sidebar shows `Unnamed Page N`, the Edit title field uses it as placeholder, and Read view adds no separate static title heading

#### Scenario: Read view omits static title heading
- **WHEN** a page with a YAML `title` and a body without headings is shown in Read view
- **THEN** the content area shows only the rendered Markdown body with no heading above it

### Requirement: Materialize pending drafts on explicit save
The `.md` content file for a pending page or missing-link draft MUST be created only after the draft is modified and saved with Done, `Ctrl+S`, or by leaving the page or window. The created file MUST contain managed front matter with the `mime` marker and the user's title and body, without automatically adding a body heading. Failed saves MUST leave no partial file.

#### Scenario: Saving an edited pending draft creates its file
- **WHEN** the user edits the body of a pending page draft and saves with Done or `Ctrl+S`
- **THEN** the sibling `.md` file is created with managed front matter including `mime: application/x-cartapacio-note` and the edited body

#### Scenario: Saving an edited missing-link draft creates the linked file
- **WHEN** the user edits a missing-link draft and saves with Done or `Ctrl+S`
- **THEN** the `.md` file is created at the linked path with managed front matter and the edited body

#### Scenario: Failed first save leaves no partial file
- **WHEN** saving an edited pending or missing-link draft fails
- **THEN** no partial `.md` file remains, the draft content stays visible, and the save-failure banner is shown

### Requirement: Explicit save with Done or Ctrl+S
The application MUST save modifications to any page only when the user changes its title or body and then activates Done, presses `Ctrl+S`, or leaves the page, notebook, or window; leaving is equivalent to Done. There MUST be no debounce autosave, and saving MUST refresh `updated` while preserving metadata and handling failures with the persistent Retry banner.

#### Scenario: Editing does not autosave while staying in Edit
- **WHEN** the user modifies the title or body and pauses in Edit view
- **THEN** the file is not written until Done, `Ctrl+S`, or leaving the page or window

#### Scenario: Done saves and returns to Read
- **WHEN** the user modifies a page in Edit view and activates Done
- **THEN** the modified title and body are written, and the page switches to Read view

#### Scenario: Ctrl+S saves without leaving Edit
- **WHEN** the user modifies a page in Edit view and presses `Ctrl+S`
- **THEN** the pending changes are written immediately and Edit view remains open

#### Scenario: Leaving with changes saves like Done
- **WHEN** the user modifies a page in Edit view and opens another page, closes the window, or quits without pressing Done or `Ctrl+S`
- **THEN** the pending changes are saved as if Done had been activated before leaving

#### Scenario: No explicit Save control
- **WHEN** a page is open in the editor
- **THEN** the header bar does not show a Save button and no successful-save toast is displayed

## MODIFIED Requirements

### Requirement: Open a note from the sidebar
Selecting a page in the sidebar MUST open it in the content area: marker-valid Markdown pages open in Read view, pending page drafts open in Edit view as drafts, and the active page is indicated in the sidebar by more than color alone and an accessible selected state.

#### Scenario: Selecting a valid note
- **WHEN** the user selects a readable marker-valid `.md` page in the sidebar
- **THEN** its rendered page opens in Read view showing only the rendered Markdown body without a separate static title heading, and its sidebar row shows both selected and non-color active cues

#### Scenario: Selecting an implicit directory page
- **WHEN** the user selects a sidebar page backed by a directory with pages and no sibling `.md` file
- **THEN** an Edit view draft opens with the directory name as its title and an empty body without creating a file

#### Scenario: Switching to another note
- **WHEN** the user selects a different existing `.md` page
- **THEN** pending changes for the current page are saved like Done and the newly selected page opens in Read view and becomes the active sidebar row

### Requirement: Content-based modified state
A page MUST be considered changed only while its editor body or title differs from the loaded saved values. Reverting all edits before a save MUST leave the page unmodified and MUST NOT write to disk.

#### Scenario: Reverting edits clears modified state
- **WHEN** the user edits an existing page and restores the exact original body and title before saving
- **THEN** no write occurs and the page remains unmodified

#### Scenario: Reverting an implicit draft writes nothing
- **WHEN** the user types into a pending draft and then removes all text again before saving
- **THEN** no `.md` file is created

### Requirement: Flush pending changes before leaving
Before opening another page or notebook, switching to the tasks view, navigating history, closing the window, or quitting, the application MUST save pending body and title changes as if Done had been activated, without showing a Save / Discard / Cancel dialog. If the save fails, the application MUST keep the window or page in place and show the save-failure banner.

#### Scenario: Navigating with pending changes flushes
- **WHEN** the user opens another page or the tasks view after modifying a page
- **THEN** the pending change is saved like Done first and navigation proceeds without a dialog

#### Scenario: Closing with pending changes flushes
- **WHEN** the user closes the window or quits after modifying a page
- **THEN** the pending change is saved like Done before the window closes

#### Scenario: Failed flush blocks silent loss
- **WHEN** saving pending changes fails during navigation or window close
- **THEN** the current page or window stays open, the editor content remains intact, and the save-failure banner with Retry is shown

### Requirement: Editor error feedback
When saving a page fails, the application MUST show a persistent banner on the page with a Retry action and keep the current editor content intact, without creating a partial or empty file for a pending page draft.

#### Scenario: Save operation fails
- **WHEN** writing the open page fails during explicit save
- **THEN** a persistent error banner with Retry appears and the unsaved editor content remains in place

#### Scenario: Saving an implicit draft fails
- **WHEN** writing a pending page draft fails on its first save
- **THEN** the error banner appears, the draft remains open, no sibling `.md` file is left created, and the content is not lost

#### Scenario: Retry succeeds
- **WHEN** the user activates Retry after a save failure and writing now succeeds
- **THEN** the page is written, the error banner disappears, and the editor stays on the page

### Requirement: New pages open in Edit mode
Creating a new page, opening a pending page draft, or opening a missing-link draft MUST open the page in Edit view. `New Page` MUST focus its inline title field. When opening a notebook without a matching namesake page, the newly created initial page MUST open in Edit view with its inline title field focused.

#### Scenario: New note opens in Edit
- **WHEN** the user activates `New Page`
- **THEN** the new unnamed page opens in Edit view with its title field focused

#### Scenario: New folder draft opens in Edit
- **WHEN** the user opens a pending page
- **THEN** the page opens in Edit view as an editable draft without creating a `.md` file

#### Scenario: Missing initial notebook page opens in Edit
- **WHEN** the user opens a notebook with no namesake top-level page
- **THEN** the newly created initial page opens in Edit view with its title field focused

## REMOVED Requirements

### Requirement: Autosave page changes
**Reason**: Saving now requires an explicit Done or `Ctrl+S` action, or leaving the page/window, after the user modifies a page; debounced autosave is removed for all pages.
**Migration**: None; editor behavior changes immediately with no note file migration.

### Requirement: Open implicit directory pages as drafts
**Reason**: Replaced by pending pages for intermediate directories containing pages plus missing-link drafts; folders without descendant pages are transparent asset folders or unmanaged files.
**Migration**: None.

### Requirement: Autosave persistence of implicit pages
**Reason**: Replaced by explicit materialization on Done, `Ctrl+S`, or leaving after the draft is modified; there is no debounced autosave.
**Migration**: None.

### Requirement: Malformed note error state
**Reason**: Files with malformed or non-marker front matter are not Cartapacio notes and are never opened as pages; inside a page bundle they are assets handled by the system, and outside bundles they are ignored.
**Migration**: None.

### Requirement: Display note title from metadata
**Reason**: Plain Markdown pages and implicit directory pages are replaced by marker-valid pages, pending pages, and missing-link drafts with updated title fallbacks.
**Migration**: None; the replacement requirement is `Display page title from metadata`.
