# note-editor Specification

## Purpose
Opens notes from the sidebar, edits Markdown source with a strict Markdown preview toggle, saves changes safely, and guards unsaved work following GNOME HIG patterns.

## Requirements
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

### Requirement: Read-first page view
Opening an existing page MUST show the rendered Read view by default instead of the Markdown editor. Read view MUST render the page body using strict Markdown rules with enabled capability contributions, without adding a separate static title heading above the body.

#### Scenario: Existing page opens rendered
- **WHEN** the user opens a readable `.md` page from the sidebar, history, or a link
- **THEN** the content area shows the Read view with the rendered Markdown body and no separate static title heading instead of the source editor

#### Scenario: Navigation resets to Read
- **WHEN** the user is in Edit view and opens a different existing page after pending changes flush
- **THEN** the newly opened page is shown in Read view

#### Scenario: In-place page change preserves mode
- **WHEN** the open page is renamed or moved while the user is in Read or Edit view
- **THEN** the same page remains open in the same view mode

### Requirement: Read view Markdown rendering
Read view MUST render the note body using strict CommonMark rules, excluding YAML front matter from display and leaving CamelCase text as plain text; explicitly enabled capabilities and the active GitHub Markdown plugin MAY add declared embedded Markdown elements or syntax extensions inside the rendered body without changing the note file. When the GitHub Markdown plugin is disabled or unavailable, bare URLs and GitHub-only syntax MUST fall back to plain text or ordinary Markdown.

#### Scenario: Standard Markdown renders in Read view
- **WHEN** the page body contains headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** Read view displays each construct with its standard Markdown visual structure

#### Scenario: Front matter and CamelCase stay out of links
- **WHEN** the note has YAML front matter and its body contains `SomePageName` or, while the GitHub Markdown plugin is disabled or unavailable, a bare URL
- **THEN** Read view omits the front matter metadata and displays those words as plain text rather than links

#### Scenario: Enabled capability extends Read view
- **WHEN** an optional Read-view capability or the GitHub Markdown plugin is enabled for the notebook in Notebook Settings and the page uses its supported syntax or triggers its embedded document contribution
- **THEN** Read view includes that capability's or plugin's declared element inside the rendered Markdown document alongside the strict Markdown baseline

#### Scenario: Edit view remains raw Markdown
- **WHEN** the user switches to Edit view with optional capabilities or the GitHub Markdown plugin enabled
- **THEN** the editor shows only the original raw Markdown source including GitHub-only syntax, excluding front matter and rendered widgets

#### Scenario: GitHub Markdown renders in Read view
- **WHEN** the GitHub Markdown plugin is active and the page contains GitHub alerts, footnotes, strikethrough, autolink literals, safe HTML, or emoji shortcodes
- **THEN** Read view renders their corresponding elements while preserving selection and the original note bytes

### Requirement: Read view pipe tables
The Read view MUST render parsed pipe-table blocks as accessible grid widgets embedded in the document flow, with header emphasis, column alignment, word-wrapped natural cells, adaptive page expansion for wide tables, horizontal scrolling only when the window is still too narrow, inline formatting, theme-aware contrast-safe styling, and readable fallback text if rendering is unavailable. Edit view MUST show the original pipe-table Markdown source unchanged.

#### Scenario: Pipe table renders as a grid in Read view
- **WHEN** the Tables capability is enabled and the page contains a GitHub-style pipe table with a header row, delimiter alignments, and body rows
- **THEN** Read view displays an accessible table grid with header cells, aligned and wrapped body cells, readable borders, and surrounding paragraphs and headings in their normal order

#### Scenario: Inline formatting inside table cells
- **WHEN** table cells contain emphasis, strong text, inline code, links, or task markers
- **THEN** cells preserve their semantic inline styling, links keep available or broken presentation and non-color cues, and plain-text accessible labels remain readable

#### Scenario: Disabled Tables renders paragraph fallback
- **WHEN** the Tables capability is disabled for the notebook and a page contains pipe-table Markdown
- **THEN** Read view shows the pipe-table syntax as ordinary paragraph text without a table grid and note bytes remain unchanged

#### Scenario: Edit view keeps raw table source
- **WHEN** the user opens a page containing a table in Edit view
- **THEN** the editor shows only the original raw Markdown table source with pipes and delimiter lines, excluding rendered table widgets

#### Scenario: Tables follow theme and accessibility settings
- **WHEN** the color theme, high-contrast mode, or large-text setting changes while a table is displayed
- **THEN** the table cells and borders refresh with contrast-safe palette colors and structural borders, remain readable without relying on color alone, and expose Table, ColumnHeader, and Cell accessibility roles with plain labels

### Requirement: Adaptive reading page width
The Read view page and reading column MUST normally keep a comfortable reading measure, but MUST expand intelligently up to the available window width when the page contains wide embedded content such as a pipe table that needs more room. When the window is narrower than that content requirement, the page MUST fit the window and wide tables MUST scroll horizontally. The adaptive width MUST recalculate when content or window size changes and reset to the default while outside Read view.

#### Scenario: Wide table expands the page within the window
- **WHEN** a Read-view page contains a wide table whose natural columns need more room than the default reading measure and the window is wide enough
- **THEN** the page and reading column expand enough to show the complete table without horizontal scrolling while keeping normal margins and surrounding content usable

#### Scenario: Ordinary prose keeps the default reading measure
- **WHEN** a Read-view page contains only ordinary prose or narrow content that fits the default measure
- **THEN** the page and reading column keep the comfortable default widths instead of stretching across the window

#### Scenario: Narrow window falls back to horizontal table scrolling
- **WHEN** the window is narrower than the width required by a wide table
- **THEN** the page fits the available window width and the table scrolls horizontally within the reading area without page overflow or mid-word breaks

#### Scenario: Leaving Read view restores the default page width
- **WHEN** the user switches to Edit, Resources, or Tasks and later returns to Read view
- **THEN** the page width resets to the default while away and recalculates from the current page content on return

### Requirement: Read and edit mode controls
The header bar MUST show a visible labelled mode button: pencil icon plus `Edit` in Read view and check icon plus `Done` in Edit view. The button MUST have header-capitalized tooltips and accessible names, and `Ctrl+E` MUST toggle between Read and Edit without discarding editor content. Suggested and destructive action buttons MUST keep their semantic background surfaces on hover.

#### Scenario: Read header shows Edit
- **WHEN** a page is shown in Read view with no error or tasks page active
- **THEN** the header bar shows a visible `Edit` button with tooltip `Edit Markdown` and accessible name `Edit Page`, and activating it opens Edit view with the current page content preserved

#### Scenario: Edit header shows Done
- **WHEN** a page is shown in Edit view
- **THEN** the header bar shows a visible `Done` button with tooltip `Finish Editing` and accessible name `Done Editing`

#### Scenario: Ctrl+E toggles mode
- **WHEN** the user presses `Ctrl+E` in Read view
- **THEN** Edit view opens with the current content preserved; when pressed in Edit view it follows the same flush-and-return behavior as Done

#### Scenario: Suggested and destructive actions keep their surface on hover
- **WHEN** the user hovers a suggested or destructive action button such as Done
- **THEN** its background stays tinted with its accent or danger color instead of reverting to the neutral grey button surface

### Requirement: Readable adaptive content layout
The editor and preview MUST constrain text to a readable maximum width in wide windows and MUST use system typography or relative scaling that responds to large-text settings and stays readable in high-contrast mode.

#### Scenario: Wide window readable layout
- **WHEN** the window is widened beyond a comfortable reading width with a note open
- **THEN** the editor and preview keep text within a constrained readable width instead of stretching across the whole window

#### Scenario: Large text and high contrast
- **WHEN** large text or high-contrast mode is enabled
- **THEN** editor and preview text remains readable and controls remain distinguishable without relying on color alone

### Requirement: Read view measure and vertical rhythm
Read view MUST constrain rendered body text to a comfortable reading measure of roughly 45–75 characters per line with generous page margins and MUST apply relaxed body leading and consistent vertical spacing between paragraphs, headings, lists, and embedded blocks. Edit view MUST keep a wider source-editing width without reducing Read-view readability.

#### Scenario: Wide window keeps a readable measure
- **WHEN** the window is widened beyond a comfortable reading width while a page is open in Read view
- **THEN** the body text remains in a constrained column within the comfortable character measure with generous margins on both sides

#### Scenario: Narrow window adapts without clipping
- **WHEN** the window is narrowed to a compact width while a page is open in Read view
- **THEN** the reading column shrinks with the available width without horizontal clipping or page overflow

#### Scenario: Body leading and block spacing remain relaxed
- **WHEN** a page contains consecutive paragraphs, headings, lists, and embedded blocks
- **THEN** wrapped lines have relaxed leading, blocks are separated by consistent spacing, and headings have more space above than below

### Requirement: Read view typographic hierarchy and emphasis
Read view MUST use the system sans-serif font for body text and headings and the system monospace font for code, with relative sizes that respond to system large-text settings and no hard-coded point sizes. H1–H3 MUST use clearly distinct size steps, H4–H6 MUST remain distinguishable at body scale through weight or color, and emphasis MUST NOT use italic, oblique, or synthesized oblique faces.

#### Scenario: Top-level headings form distinct steps
- **WHEN** a page contains H1, H2, and H3 headings near body text
- **THEN** each heading level is visibly larger than the next at clearly separated relative sizes and uses stronger weight than body text

#### Scenario: Deep headings stay distinguishable at body scale
- **WHEN** a page contains H4, H5, and H6 headings interleaved with body text
- **THEN** each heading remains identifiable through weight or color without using near-duplicate font sizes

#### Scenario: Emphasis avoids synthetic oblique faces
- **WHEN** a page contains emphasized Markdown text in any system font configuration, including when no true italic face is available
- **THEN** Read view distinguishes the emphasis with a non-italic medium weight and secondary ink without rendering an italic, oblique, or synthesized oblique face and without making it identical to strong text

#### Scenario: Large text settings scale typography relatively
- **WHEN** the system large-text setting changes while a page is open in Read view
- **THEN** body text, headings, and code scale relative to the system text size while preserving the hierarchy and readable measure

### Requirement: Read view semantic theme colors
Read view MUST derive text, headings, links, page background, code surfaces, syntax tokens, task markers, and rules from the selected color theme. Automatic MUST use system Adwaita colors with colorblind-safe semantic roles; named themes MUST meet contrast against their page and code surfaces. Color MUST NOT be the only cue, and colors MUST refresh on theme or contrast changes.

#### Scenario: Light and dark themes use matching semantic roles
- **WHEN** the application switches between light and dark styles while Automatic is active and a page is open in Read view
- **THEN** text, secondary text, headings, links, code surfaces, syntax token colors, task marker colors, and rules update to theme-appropriate colors for the active style

#### Scenario: Named color theme applies its complete Read-view palette
- **WHEN** a named color theme is selected and a page is open in Read view
- **THEN** the page background, text, secondary text, headings, links, code surfaces, syntax token colors, task marker colors, and rules use the selected theme's contrast-checked colors

#### Scenario: Colorblind-safe palette keeps roles distinguishable
- **WHEN** a page uses Automatic and contains headings, a language-tagged code block with keywords, types, functions, strings, numbers, and comments, plus pending and completed tasks in light or dark style
- **THEN** headings are blue-tinted, syntax roles use distinct contrast-checked colors, and task markers use red crosses for pending items and green checks for completed items

#### Scenario: Links keep a non-color cue
- **WHEN** a page contains a Markdown link in Read view
- **THEN** the link uses the active theme's link color and remains visibly underlined

#### Scenario: High contrast flattens decoration
- **WHEN** high-contrast mode is enabled while a page is open in Read view with any color theme selected
- **THEN** decorative tints, theme page backgrounds, heading colors, syntax token colors, code-block surfaces, and task marker colors collapse to the active high-contrast foreground and background while emphasis, links, code, task marker shapes, quotes, and rules remain distinguishable through weight, underline, shape, borders, or monospace styling

### Requirement: Read view code syntax highlighting
Read view MUST syntax-highlight fenced code blocks whose info string names a supported language using semantic token roles for keywords, types, functions, strings, numbers, and comments, without changing the source text or note bytes. Language-less, indented, or unsupported-language code blocks MUST fall back to plain monospace code on the shared code surface, and syntax highlighting MUST use only the active Read-view palette and monospace typography.

#### Scenario: Supported fenced code block highlights
- **WHEN** a page contains a fenced code block tagged with a supported language such as `rust`, `python`, `javascript`, `typescript`, `json`, `yaml`, `toml`, `bash`, `c`, `cpp`, `java`, `kotlin`, `go`, `sql`, or `ruby`
- **THEN** Read view renders the exact code text with semantic syntax token colors and non-color weight cues on the code block surface

#### Scenario: Unknown or untagged code falls back to plain code
- **WHEN** a code block is indented, has no info string, or names an unsupported language
- **THEN** Read view renders its exact text as plain monospace code without syntax token coloring or error messaging

#### Scenario: Syntax highlighting preserves text and offsets
- **WHEN** Read view renders a syntax-highlighted code block with surrounding headings, links, math, or task markers
- **THEN** selecting and copying the code yields its original characters, heading metadata offsets remain correct, and surrounding interactions continue to work

### Requirement: Read view block treatments
Read view MUST render code spans and code blocks with the system monospace font and a subtle theme surface, block quotes with an inset left rule, list markers in secondary ink with hanging indentation, and thematic breaks as a rendered horizontal rule rather than literal repeated characters.

#### Scenario: Code spans and blocks use mono and a subtle surface
- **WHEN** a page contains inline code and a fenced or indented code block
- **THEN** both use the system monospace font, the block is visually separated by a subtle theme surface and inset, and its text remains selectable

#### Scenario: Quotes and lists use structural cues
- **WHEN** a page contains a block quote and nested lists
- **THEN** the quote is marked by an inset left rule and the list markers use secondary ink with hanging indentation at each nesting depth

#### Scenario: Thematic break renders as a rule
- **WHEN** a page contains a Markdown thematic break
- **THEN** Read view displays a horizontal rule widget rather than repeated box-drawing characters, without changing document text offsets or heading navigation

### Requirement: Read view scroll stability
Clicking or focusing the Read view MUST NOT reset its scroll position to the top; the content stays at the scrolled position and standard pointer selection and keyboard scrolling continue to work.

#### Scenario: First pointer click preserves scroll position
- **WHEN** a long page is scrolled down in Read view and the user clicks within its content
- **THEN** Read view keeps the current scroll position instead of jumping to the top and pointer text selection remains available

### Requirement: Accessible editor controls
The title field and Read/Edit header controls MUST expose short accessible names and header-capitalized tooltips, and header bar controls MUST change appropriately between Read and Edit modes. The Read view MUST expose an accessible name identifying the page content.

#### Scenario: Editor controls are accessible
- **WHEN** the page title field, Read view, and header bar controls are inspected
- **THEN** each interactive control has an accessible name and tooltip describing its action and matches the current Read or Edit mode

#### Scenario: Title field state is announced
- **WHEN** the page title field is focused, edited, or has a validation error in Edit view
- **THEN** its accessible name identifies it as the page title and the validation message is available to assistive technology

#### Scenario: Read view is accessible
- **WHEN** a page is shown in Read view
- **THEN** the reading surface exposes the accessible name `Page content`, keeps text selectable, supports keyboard scrolling, and keeps links keyboard-operable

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

### Requirement: Content-based modified state
A page MUST be considered changed only while its editor body or title differs from the loaded saved values. Reverting all edits before a save MUST leave the page unmodified and MUST NOT write to disk.

#### Scenario: Reverting edits clears modified state
- **WHEN** the user edits an existing page and restores the exact original body and title before saving
- **THEN** no write occurs and the page remains unmodified

#### Scenario: Reverting an implicit draft writes nothing
- **WHEN** the user types into a pending draft and then removes all text again before saving
- **THEN** no `.md` file is created

### Requirement: Edit page title inline
In Edit view, the page area MUST present the title as an editable single-line text field. Submitting a changed non-colliding title on Return or focus loss MUST rename the page file or folder to the title's escaped slug and then show the title derived from that new filename; `Esc` MUST restore the previous title, and an empty field MUST show `Unnamed Page N`. Read view MUST NOT show an editable title field or a separate static title heading.

#### Scenario: Commit title on Return
- **WHEN** the user edits the title field in Edit view and presses Return
- **THEN** the page file or folder is renamed to the new title's escaped slug and the sidebar label refreshes from the new filename

#### Scenario: Commit title on focus loss
- **WHEN** the user edits the title field in Edit view and moves focus away
- **THEN** the new title is committed using the same escaped-slug rename and sidebar refresh flow

#### Scenario: Escape reverts title edit
- **WHEN** the user edits the title field and presses Esc before committing
- **THEN** the field restores the previous filename-derived title and no file is renamed

#### Scenario: Collision shows inline error
- **WHEN** the committed title would collide with an existing page in the same folder
- **THEN** the old filename is kept, focus returns to the title field, and an inline validation message appears below the field without a dialog

#### Scenario: Clearing the title uses placeholder
- **WHEN** the user clears an existing title and commits the empty field
- **THEN** the page is renamed to the next available `unnamed-page-N` base and the empty field shows `Unnamed Page N` as its placeholder

#### Scenario: Read view has no title field
- **WHEN** a page is shown in Read view
- **THEN** no editable title field and no separate static title heading are present, and Read displays only the rendered Markdown body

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

### Requirement: Finish editing flushes pending changes
Activating Done or pressing `Ctrl+E` in Edit view MUST flush pending body and title changes before switching to Read view. A successful flush MUST render the current content in Read view; a failed flush MUST keep Edit view open with the save-failure banner and Retry action.

#### Scenario: Done saves and shows Read view
- **WHEN** the user activates Done or `Ctrl+E` in Edit view while changes are pending
- **THEN** pending changes are written before Read view renders the current content

#### Scenario: Failed flush keeps Edit view
- **WHEN** flushing pending changes while leaving Edit view fails
- **THEN** Edit view stays open with the current content intact and the save-failure banner with Retry visible

### Requirement: Open pending and missing-link drafts
An intermediate directory containing pages (pending page) MUST open in Edit view as an editable draft with the display title derived from the directory stem and an empty body. A relative link to a missing `.md` page MUST open an equivalent draft with the display title derived from the destination filename stem. Opening either draft MUST NOT create any `.md` file or directory.

#### Scenario: Pending page opens without creating a file
- **WHEN** the user selects a pending page backed by a directory with descendant pages but no sibling `.md` file
- **THEN** Edit view opens a draft with the humanized directory title and no `.md` file is created

#### Scenario: Leaving an unedited pending draft creates no file
- **WHEN** the user opens a pending page and then selects another page without modifying it
- **THEN** no `.md` file is created and the other page opens in Read view

#### Scenario: Missing-link draft opens in Edit without creating a file
- **WHEN** the user activates a relative link to a missing `.md` page
- **THEN** Edit view opens a draft titled from the destination filename stem without creating the target file

### Requirement: Display page title from filename
Every displayed page title MUST derive from the filename stem rather than YAML metadata, using separators-to-spaces humanization with first-character capitalization, unchanged ISO dates, and `Unnamed Page N` placeholders. Legacy YAML `title` MUST be ignored for display and removed on save.

#### Scenario: Filename stem determines displayed title
- **WHEN** a page's content file is `Relaciones.md`, including when legacy front matter carries a different `title`
- **THEN** the sidebar, window title, search, tasks, properties, location suggestions, and MCP output use `Relaciones`, and Read view adds no separate title heading above the body

#### Scenario: Humanized filename title
- **WHEN** pages have stems `Mapa_de_personalidad` and `preferences-and-plugins`
- **THEN** their displayed titles are `Mapa de personalidad` and `Preferences and plugins`

#### Scenario: Pending page uses directory stem
- **WHEN** a page is pending because its directory contains descendant pages and has no sibling `.md` file
- **THEN** its display title is derived from the directory stem in the sidebar and Edit view title field

#### Scenario: Missing-link draft uses destination stem
- **WHEN** a missing-link draft is opened from a destination `new-idea.md`
- **THEN** its display title is `New idea` without creating the target file

#### Scenario: Untitled page uses placeholder
- **WHEN** a page base path uses an `unnamed-page-N` placeholder
- **THEN** the sidebar shows `Unnamed Page N`, the Edit title field uses it as placeholder, and Read view adds no separate static title heading

#### Scenario: Legacy YAML title is ignored and removed on save
- **WHEN** a page file has a legacy YAML `title` that differs from its filename and the user saves the page
- **THEN** the displayed title remains derived from the filename and the saved front matter omits `title` while preserving other metadata

#### Scenario: Read view omits static title heading
- **WHEN** a page with a body without headings is shown in Read view
- **THEN** the content area shows only the rendered Markdown body with no heading above it

### Requirement: Materialize pending drafts on explicit save
The `.md` content file for a pending page or missing-link draft MUST be created only after the draft is modified and saved with Done, `Ctrl+S`, or by leaving the page or window. The created file MUST contain managed front matter with the `mime` marker, timestamps, and the user's body without writing a YAML `title` or automatically adding a body heading. Its displayed title MUST be derived from the materialized filename. Failed saves MUST leave no partial file.

#### Scenario: Saving an edited pending draft creates its file
- **WHEN** the user edits the body of a pending page draft and saves with Done or `Ctrl+S`
- **THEN** the sibling `.md` file is created with managed front matter including `mime: application/x-cartapacio-note` and the edited body, and its display title comes from the filename

#### Scenario: Saving an edited missing-link draft creates the linked file
- **WHEN** the user edits a missing-link draft and saves with Done or `Ctrl+S`
- **THEN** the `.md` file is created at the slugged target path with managed front matter and the edited body

#### Scenario: Failed first save leaves no partial file
- **WHEN** saving an edited pending or missing-link draft fails
- **THEN** no partial `.md` file remains, the draft content stays visible, and the save-failure banner is shown

### Requirement: Explicit save with Done or Ctrl+S
The application MUST save modifications to any page only when the user changes its title or body and then activates Done, presses `Ctrl+S`, or leaves the page, notebook, or window; leaving is equivalent to Done. There MUST be no debounce autosave, and saving MUST refresh `updated` while preserving metadata and handling failures with the persistent Retry banner. In the packaged desktop app, saving a loaded page MUST cross the Electron IPC boundary without a payload cloning error.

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

#### Scenario: Loaded page saves through the desktop IPC bridge
- **WHEN** the user modifies an existing loaded page in Edit view and presses Ctrl+S, activates Done, or closes the window in the packaged desktop app
- **THEN** the changes are written to disk without a save or payload cloning error, Ctrl+S stays in Edit view, and Done or closing the window proceeds after saving

### Requirement: Edit view styles raw CommonMark source
Edit view MUST use CodeMirror 6 with decorations calculated from the isomorphic source model to style supported CommonMark constructs in place while every source character stays visible and editable in the active system monospace font at one stable size. Markers MUST be subdued; headings, strong, emphasis, quotes, lists, task markers, and thematic breaks MUST get semantic cues without changing note bytes. No syntax beyond strict CommonMark and task lists is added.

#### Scenario: Inline constructs styled with visible markers
- **WHEN** a page body contains headings, strong emphasis, emphasis, inline code, and links in Edit view
- **THEN** the content is styled with semantic visual cues while all Markdown markers remain visible, subdued, and editable with the original buffer text unchanged

#### Scenario: Headings keep body size
- **WHEN** a page contains headings from H1 through H6 in Edit view
- **THEN** each heading stays at the same monospace text size as body text and is distinguished by weight and heading color with its `#` markers subdued

#### Scenario: Emphasis uses true italic with non-oblique fallback
- **WHEN** a page contains emphasized text in Edit view
- **THEN** it renders with a non-synthesized italic or designed oblique face only when the active monospace family provides one; otherwise it renders with medium weight and secondary ink without an italic, oblique, or synthesized oblique face

#### Scenario: Block constructs styled in place
- **WHEN** a page contains block quotes, ordered or unordered lists, task markers, thematic breaks, and fenced or indented code blocks in Edit view
- **THEN** each construct receives its semantic visual cue while all source markers remain visible and editable

#### Scenario: Incomplete markup stays plain while typing
- **WHEN** the user types an incomplete construct such as an unclosed emphasis span or code fence in Edit view
- **THEN** the incomplete text appears as plain source text until the parser recognizes a complete construct, and the buffer content is never rewritten

### Requirement: Edit view code syntax highlighting
Edit view MUST render code spans and code blocks on the active theme's code surfaces. Fenced code blocks whose info string names a supported language MUST reuse the Read-view semantic syntax token roles, while untagged, indented, or unsupported-language blocks MUST fall back to plain monospace code on the same surface without changing source text.

#### Scenario: Supported fenced block highlights
- **WHEN** a page body contains a fenced code block tagged with a supported language in Edit view
- **THEN** its code is shown with the active theme's code-block surface and semantic syntax token colors while the fence markers remain visible and subdued

#### Scenario: Inline code and unsupported blocks fall back cleanly
- **WHEN** a page body contains an inline code span, an indented code block, or a fenced block with an unsupported or missing language in Edit view
- **THEN** each renders as plain monospace text on the active code surface without syntax token coloring or error messaging

#### Scenario: Code selection and copy preserve source
- **WHEN** the user selects and copies text from a styled code span or code block in Edit view
- **THEN** the copied text matches the original source characters exactly

### Requirement: Edit view link presentation and activation
Edit view MUST style CommonMark link labels with the active theme link color and underline and their destinations with subdued styling. A normal click MUST keep placing the editing cursor, while `Ctrl+Click` on a valid link MUST open its target using the same resolution as Read view. Broken links MUST remain distinguishable without relying on color alone.

#### Scenario: Ctrl+Click opens a valid link
- **WHEN** the user holds `Ctrl` and clicks a link with an existing page, asset, or valid external destination in Edit view
- **THEN** the link opens using the same navigation or external-resolution path as Read view

#### Scenario: Normal click keeps editing
- **WHEN** the user clicks a link or its destination without `Ctrl` in Edit view
- **THEN** the cursor moves to the clicked position for editing and no navigation occurs

#### Scenario: Broken link keeps a non-color cue
- **WHEN** a link destination is missing, escaping, or otherwise broken in Edit view
- **THEN** the link uses the broken-link underline cue and `Ctrl+Click` does not navigate away from the open page

### Requirement: Edit view styling follows theme and accessibility settings
Edit view styles MUST derive from the active color theme, high-contrast state, system monospace font, and text scale, and MUST refresh when those settings change while a page is open. High-contrast mode MUST keep constructs distinguishable through weight, underline, surfaces, or borders rather than color alone, and style refreshes MUST preserve the editing cursor and scroll position.

#### Scenario: Theme change refreshes editor styling
- **WHEN** the user switches the color theme while a page is open in Edit view
- **THEN** editor surfaces, headings, links, code colors, and syntax tokens update to the new theme while the buffer content, cursor, and scroll position stay unchanged

#### Scenario: High contrast retains non-color cues
- **WHEN** high-contrast mode is active in Edit view
- **THEN** headings, emphasis, strong text, links, code surfaces, and syntax remain distinguishable through weight, underline, surfaces, or borders while text remains readable

#### Scenario: Monospace font and scale change preserve editing state
- **WHEN** the system monospace font or text scale changes while a page is open in Edit view
- **THEN** editor text and styled spans update to the new metrics without losing the editing cursor or scroll position

### Requirement: Undo and redo in Edit view
Edit view MUST provide text undo and redo through the GNOME standard keyboard shortcuts (`Ctrl+Z` and `Ctrl+Shift+Z`), with history scoped to the open page and preserved across source restyling and presentation refreshes without changing note bytes.

#### Scenario: Undo and redo typing changes
- **WHEN** the user edits a page body in Edit view and presses `Ctrl+Z`, then `Ctrl+Shift+Z`
- **THEN** the most recent edit is undone and then reapplied without changing the page's saved file until explicit save

#### Scenario: Undo history resets when another page loads
- **WHEN** the user opens a different page or reloads the current page from disk
- **THEN** `Ctrl+Z` cannot restore text from the previously open page

#### Scenario: Styling and theme refreshes keep undo history
- **WHEN** source styling, theme, high-contrast, or text-scale refreshes run while the editor has undoable edits
- **THEN** the editor content, cursor, selection, and undo/redo history remain intact

### Requirement: Crash recovery snapshots for unsaved edits
While a page or draft has unsaved title or body changes, the application MUST maintain a recovery snapshot outside the notebook under the platform state directory and MUST clear it after a successful save or explicit discard; snapshots MUST NOT create or modify notebook files. Parsing/rendering work MUST run off the typing critical path with Web Worker/debounce/block memoization and lazy capability rendering.

#### Scenario: Modified page is snapshotted outside the notebook
- **WHEN** the user modifies a page body or title and leaves it unsaved
- **THEN** a recovery snapshot is persisted under the user state directory and no new file or change appears inside the notebook folder

#### Scenario: Unclean exit shows a persistent recovery banner
- **WHEN** the application exits without saving a snapshot and starts again
- **THEN** the main window shows a persistent recovery banner with a `Review` action instead of popping up an unsolicited dialog, and the user can open the recovery list deliberately to restore the page into the editor or discard it

#### Scenario: Recovery list actions are explicit
- **WHEN** the user activates `Review` on the recovery banner
- **THEN** an accessible modal recovery list opens with parent window, initial focus, localized `Restore` and `Discard` actions, and `Esc`/cancel closes it without changing snapshots or notebook files

#### Scenario: Save or discard clears the snapshot
- **WHEN** the user saves the page successfully or explicitly discards its recovery snapshot
- **THEN** the corresponding snapshot is removed and a later clean start does not offer it again

#### Scenario: Recovered draft still materializes only on save
- **WHEN** the user restores a recovery snapshot for a pending or missing-link draft
- **THEN** the draft returns to Edit view in memory and its `.md` file is created only when the user explicitly saves it

### Requirement: External change detection before saving
Before writing an existing note, the application MUST compare the current on-disk file snapshot against the content hash, size, modification time, and baseline captured when that note was loaded or last saved, and MUST NOT silently overwrite externally changed, deleted, or replaced files. Watcher notifications MAY mark the page externally changed but MUST NOT replace dirty content or show an unsolicited dialog.

#### Scenario: External edit stops an overwrite
- **WHEN** a note is changed on disk by another program while it is open and the user attempts to save local edits
- **THEN** the save is blocked, the editor content remains intact, and the application presents a conflict with explicit reload, overwrite, and cancel choices

#### Scenario: External deletion stops recreation without confirmation
- **WHEN** an open note is deleted or moved externally and the user attempts to save local edits
- **THEN** the save is blocked and the user must explicitly choose whether to recreate the file or cancel

#### Scenario: Non-note replacement is never overwritten
- **WHEN** an open note path is replaced externally by a file that is no longer a valid Cartapacio note
- **THEN** the application refuses to overwrite it and reports the conflict without deleting or modifying the replacement file

#### Scenario: Unchanged disk file saves normally
- **WHEN** the on-disk note still matches the loaded or last-saved snapshot and the user saves edits
- **THEN** the note is saved atomically and the conflict baseline is updated to the newly saved contents

### Requirement: Conflict resolution choices
A save conflict MUST be presented only in immediate response to a deliberate save/flush action as a parented modal alert dialog following GNOME HIG: Cancel appears first with initial focus, Esc cancels, and the destructive Overwrite or Recreate action uses the destructive style without being bound to Return; the dialog MUST offer reload from disk, overwrite with the editor content, or cancel and stay in Edit view.

#### Scenario: Reload replaces the editor with disk content
- **WHEN** the user chooses reload from disk in a conflict
- **THEN** the editor loads the current marker-valid disk content, clears the conflict, and does not write to disk

#### Scenario: Overwrite writes the edited content explicitly
- **WHEN** the user explicitly chooses overwrite in a conflict
- **THEN** the application writes the editor title and body through the atomic note path and clears the conflict

#### Scenario: Cancel keeps local edits and the banner
- **WHEN** the user chooses cancel in a conflict
- **THEN** the editor keeps the local changes, remains in Edit view, and a persistent conflict banner lets the user resolve it again later

#### Scenario: Conflict dialog follows HIG button rules
- **WHEN** the conflict dialog opens with keyboard or assistive technology in any shipped locale
- **THEN** Cancel is the first button and initial focus, Esc activates Cancel, Overwrite/Recreate is destructive-styled and never activated by Return, and all labels, explanations, and accessible names are complete translated messages

### Requirement: Responsive crash-recovery snapshots
Crash-recovery capture MUST avoid redundant full-body writes when the draft content hash/title is unchanged and MUST schedule serialization/write of large recovery snapshots without blocking typing or main-process interaction. Recovery snapshots MUST remain durable after the debounce window, persist only under the app state directory outside notebooks, and preserve restore/discard/clear-on-save semantics and exact title/body bytes.

#### Scenario: Unchanged draft skips redundant snapshot write
- **WHEN** the debounce fires after a title/body state already captured for the same page
- **THEN** no duplicate snapshot bytes are written and the existing valid snapshot remains recoverable

#### Scenario: Large draft capture does not stall editing
- **WHEN** the user edits a multi-megabyte note
- **THEN** snapshot serialization/write work runs outside the typing-critical path and the latest draft is persisted after the debounce interval

#### Scenario: Recovery fidelity and cleanup stay intact
- **WHEN** a crash occurs, the app restarts, or the user restores/discards or successfully saves the page
- **THEN** restored title/body bytes are exact, stale snapshots are removed, and no recovery file is written inside the notebook
