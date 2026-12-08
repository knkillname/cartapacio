# page-preview Specification

## Purpose

Render Cartapacio pages as a readable, sandboxed wiki while preserving Markdown
as the only source of truth.

## Requirements

### Requirement: Render Markdown as HTML

The preview SHALL render page bodies as HTML using CommonMark plus GFM tables,
strikethrough, autolinks, fenced code, and task lists. Task-list markers SHALL
become disabled checkboxes.

#### Scenario: Rendering a table

- **WHEN** a page body contains a GFM table
- **THEN** the preview contains an HTML table with header and body cells

#### Scenario: Rendering task lists

- **WHEN** a page body contains `- [ ]` and `- [x]` items
- **THEN** the preview shows unchecked and checked disabled checkboxes

#### Scenario: Rendering fenced code

- **WHEN** a page body contains a fenced code block
- **THEN** the preview contains a `<pre><code>` block with its language class

### Requirement: Render raw HTML without executing scripts

The preview SHALL render raw HTML markup but SHALL NOT execute scripts. It SHALL
disable JavaScript and JavaScript markup in the WebView and SHALL include a
content security policy with `default-src 'none'` and `script-src` disallowed.

#### Scenario: Disabling JavaScript

- **WHEN** the preview WebView is inspected
- **THEN** JavaScript and JavaScript markup are disabled

#### Scenario: Blocking an inline script

- **WHEN** a page contains `<script>alert(1)</script>`
- **THEN** the markup is present but the script cannot run because the CSP and WebView settings forbid it

### Requirement: Block remote resources

The preview SHALL allow images only from local files and data URIs. It SHALL
block remote images, scripts, styles, fonts, forms, and navigation via the
content security policy.

#### Scenario: Blocking a remote image

- **WHEN** a page references `https://example.com/pic.png`
- **THEN** the CSP's `img-src` does not allow remote origins

#### Scenario: Loading a local image

- **WHEN** a page references a local vault asset
- **THEN** the CSP allows `file:` images

### Requirement: Navigate internal links

Activating a local page link SHALL open the matching page in the same window
and SHALL record it in navigation history. Relative destinations SHALL resolve
from the page's directory and root-style destinations from the Wiki Folder root,
and both SHALL remain inside the Wiki Folder.

#### Scenario: Opening a relative page link

- **WHEN** a link resolves to the `Projects/Roadmap` page
- **THEN** the window shows the Roadmap page and updates its history

#### Scenario: Opening a link to another section

- **WHEN** a page in `Chronicles` links to `../Projects/Roadmap.md`
- **THEN** the window shows the Roadmap page

#### Scenario: Opening a root-style link

- **WHEN** a link resolves to `/Projects/Roadmap.md`
- **THEN** the window shows the Roadmap page

### Requirement: Scroll to same-page anchors

Activating a link that targets a fragment of the current page SHALL scroll the
preview to the matching element and SHALL NOT open another page.

#### Scenario: Following a table-of-contents entry

- **WHEN** a TOC link points to a heading on the current page
- **THEN** the preview scrolls to that heading and keeps the page visible

### Requirement: Open external links

Activating an HTTP, HTTPS, or mail link SHALL hand the URI to the user's default
application and SHALL NOT navigate the preview.

#### Scenario: Opening an external link

- **WHEN** a link points to `https://example.com`
- **THEN** the default URI handler receives it and the preview stays on the page

### Requirement: Report broken links

Activating a local link whose page target is missing SHALL create that page at
the resolved Wiki Folder path and open it for editing. A local link that does
not resolve to a creatable page SHALL show an `Adw.Toast` and SHALL leave the
current page visible.

#### Scenario: Following a broken link

- **WHEN** a link points to the missing local page `Projects/Notes`
- **THEN** the page is created and opened in Edit

#### Scenario: Following a non-page broken link

- **WHEN** a link points to a missing non-page path
- **THEN** a "Page not found" toast appears and the current page remains

#### Scenario: Failing to create a page

- **WHEN** the missing page cannot be created
- **THEN** a toast explains the failure and the current page remains

### Requirement: Constrain content width and adapt appearance

The preview SHALL use Adwaita-aligned typography, a maximum content width, and
underlined links that do not rely on colour alone. It SHALL provide dark and
high-contrast styling and SHALL follow the Adwaita dark preference.

#### Scenario: Constraining width

- **WHEN** a page is rendered in a wide window
- **THEN** its content is limited to a readable maximum width

#### Scenario: Following dark mode

- **WHEN** the application uses the dark colour scheme
- **THEN** the preview renders with the dark appearance class

### Requirement: GTK-free renderer

The Markdown renderer SHALL not import GTK, Adwaita, WebKit, or Gio and SHALL
run without a graphical environment.

#### Scenario: Importing the renderer without GTK

- **WHEN** `cartapacio.preview_renderer` is imported in a process without GTK
- **THEN** it imports successfully and does not load `gi`
