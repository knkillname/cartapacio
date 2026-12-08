# 📝 Changelog

All notable changes to Cartapacio are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 📦 [Unreleased]

### ✨ Added

- The documentation now has a user guide and a developer guide, so you can
  find installation, everyday tasks, security details, and contributor
  workflows in one place.
- A changelog now records each release in plain language.
- A Wiki Folder can now include a `cartapacio.yaml` file to choose its own
  colour scheme. If the file has a problem, the folder still opens with a
  warning and safe defaults.
- Each Wiki Folder now has its own plugin switches, so built-in extras can be
  turned on or off without affecting other folders. Any plugin problem is shown
  in plain language in the same dialog.
- Pages can now show equations with familiar Markdown syntax. Write inline math
  as `$...$` or `\(...\)`, and display math as `$$...$$` or `\[...\]`. A `math`
  fenced block and an existing `span.math` wrapper still work. Equations appear
  as accessible MathML, and notation outside the supported set shows the source
  with a readable error.
- A safe pane is now ready for future diagram and interactive extras, with an
  open-larger view and a readable fallback when a widget cannot load.
- Pages can now show Mermaid flowcharts and sequence diagrams from a `mermaid`
  fenced block. Diagrams work offline, follow the current theme, and open larger
  on demand.
- Long pages can now opt into a generated contents list with `toc: true` in
  front matter. The list links to each heading, handles duplicate headings, and
  stays out of the page source.
- The page menu now has a **What Links Here** dialog. It lists the pages that
  link to the page you are reading, with the link text and a short source line,
  and opens the source page when selected.
- Front matter can now carry an optional description, categories, tags, aliases,
  and redirect. The new **Page Information** dialog shows these values with the
  title, word count, headings, timestamps, and link counts, and reports an
  invalid value as a warning instead of rejecting the page. Metadata is also
  searchable.
- Pages can now be reached by case-insensitive aliases, and a page with a
  `redirect` opens its canonical target. Duplicate aliases and broken or looping
  redirects are reported in plain language without changing the page source.
- Pages can now be browsed by the categories in their front matter. Category
  chips appear in Page Information and under the rendered page, the main menu
  lists every category with its pages, and search results can be filtered by
  category. Matching ignores case and never writes category pages into the
  Wiki Folder.
- A new **Special Pages** surface gathers All pages, Categories, Wanted pages,
  Orphaned pages, and a Random page in one dialog. It shows counts, marks itself
  stale after an edit, and can refresh without creating files in the Wiki
  Folder. Keyboard shortcuts open the surface and jump to a random page.
- Local plugins can now be installed once for the user from a documented
  folder. Every plugin starts off and needs explicit consent per vault, with a
  dialog naming its author, version, capabilities, and in-process privileges.
  Enable, disable, remove, and diagnostics flows are included.
- Clicking a link to a page that does not exist yet now creates the page at that
  path and opens it for editing. The same works from the Wanted pages list. A
  new **Discard** button can undo the whole edit session, and discarding a page
  you just created deletes it.

### 🔧 Changed

- The release notes and release checklist now live in the developer guide.

### 🐛 Fixed

- The sidebar now follows links, history, and other navigation instead of
  keeping the old page highlighted.
- Links between sections and same-page table-of-contents links now open or
  scroll to the right place.
- Inline diagrams stay matched to their own page, and expanded diagrams stay
  sharp at every zoom level.

## 🎉 [0.1.0] - 2026-12-07

### ✨ Added

- Browse a Wiki Folder as sections and pages, with breadcrumbs and history.
- Read Markdown pages in a clean preview with tables, task lists, and fenced
  code.
- Edit Markdown with syntax highlighting and automatic saving.
- Create, rename, move, and delete pages and sections, with links updated for
  you and undo available after an operation.
- Attach files to a page namespace and link them from Markdown.
- Search page titles and bodies without leaving the application.
- Use the keyboard for the main actions, and switch between light, dark, and
  high-contrast appearances.
- Install Cartapacio on Ubuntu and Debian systems with a native package.

### 🔧 Changed

- A page written by a newer version of Cartapacio opens read-only instead of
  being edited unsafely.

### 🐛 Fixed

- The preview now fills the page pane instead of collapsing.

### 🔒 Security

- The preview cannot run scripts or load remote resources. Pages with raw HTML
  remain readable but inert.
