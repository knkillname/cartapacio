# 📓 Cartapacio

Welcome to **Cartapacio** — a calm, local-first notebook for your Markdown pages, built with Rust, GTK4, and libadwaita for Ubuntu 26.04.

Cartapacio treats an ordinary folder on your disk as a notebook. There is no database, no proprietary format, and no manifest file: your pages are plain UTF-8 `.md` files you can read, sync, version, and edit with any other tool. Cartapacio simply gives them a thoughtful GNOME desktop home.

## ✨ Highlights

- **Plain-folder notebooks** — open any folder and browse its pages and subpages in a nested sidebar tree.
- **Read-first Markdown pages** — open pages as rendered Markdown documents with enabled optional capabilities and switch to Edit mode to edit raw Markdown with YAML front matter.
- **Page management** — create, rename inline, move, and delete pages with their subpages, autosave, undo, and inline validation.
- **Page metadata** — edit page tags and inspect capability-enabled page information in the Properties dialog while managed timestamps and unknown YAML stay safe.
- **Pending tasks** — see every open `- [ ]` task across the notebook and mark it done from one place through the enabled-by-default Tasks Explorer plugin.
- **Journal** — jump to today's entry or pick a date; entries are stored as normal pages under `Journal/YYYY/MM/`.
- **Internal links** — follow relative `.md` links in the Read view, navigate back and forward, and keep link targets updated when pages are renamed or moved.
- **Optional Markdown capabilities and shell plugins** — a right-hand table of contents side panel, LaTeX math, Mermaid diagrams, page information in Properties, and the Tasks Explorer are enabled by default and can be disabled independently from generated Preferences without changing note files.
- **Native GNOME experience** — libadwaita styling, accessible controls, light/dark and high-contrast support, and host file-chooser integration.

## 🚀 Quick Start

### ⬇️ Install a Release

Install the latest Cartapacio release on Ubuntu 26.04 with one command:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

Or with `curl`:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

The installer detects `x86_64` or `aarch64`, installs missing GTK 4/libadwaita runtime packages when needed, downloads the matching `cartapacio-linux-<arch>.tar.gz` archive and its SHA-256 checksum from the latest GitHub release, verifies the archive, and installs the binary under `~/.local/bin` plus the desktop launcher and icon in the user's XDG data directories. It adds `~/.local/bin` to your shell configuration when needed.

Running the same install command again updates or reinstalls an existing Cartapacio installation in place, even when the requested version is already installed, so it can repair a damaged or incomplete installation. The binary, desktop launcher, and icon are replaced atomically while your notebooks, preferences, saved state, and shell configuration stay untouched; a failed dependency check, download, or checksum verification leaves the existing installation unchanged.

Pass installer options after `bash -s --`:

```bash
# Install a specific release tag
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash -s -- --version 0.1.0

# Install under a custom prefix without changing shell configuration
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash -s -- --prefix "$HOME/apps/cartapacio" --no-modify-path
```

Supported options:

- `--version VERSION` — install a specific release (`0.1.0` or `v0.1.0`) instead of the latest release.
- `--prefix DIR` — install under `DIR` (default: `$HOME/.local`).
- `--no-modify-path` — do not update your shell rc file with `DIR/bin`.
- `--no-install-deps` — fail with the manual apt command instead of automatically installing missing runtime packages.

Cartapacio needs GTK 4.22 and libadwaita 1.9 runtime libraries, included by default on Ubuntu 26.04. If `libgtk-4.so.1` or `libadwaita-1.so.0` is missing, the installer runs `apt-get` (through `sudo` when needed) to install `libgtk-4-1` and `libadwaita-1-0`, then re-checks the libraries before continuing.

Releases are published by pushing a version tag that matches `Cargo.toml`:

```bash
git tag v0.1.0
git push origin v0.1.0
```

The `.github/workflows/release.yml` workflow builds Ubuntu 26.04 release binaries for `x86_64` and `aarch64`, packages them with checksums, and creates the GitHub Release. See [CHANGELOG.md](CHANGELOG.md) for the release history.

### 📋 Prerequisites for Running from Source

- Ubuntu 26.04 (or a similar GNOME/Linux desktop)
- Rust toolchain
- GTK4 and libadwaita development libraries (for example, `sudo apt install libgtk-4-dev libadwaita-1-dev libglib2.0-dev`)

### ▶️ Run Cartapacio from Source

From the project root:

```bash
cargo run
```

`cargo run` builds the app and opens Cartapacio on your desktop. If the window does not render (for example, without `/dev/dri`), try:

```bash
GSK_RENDERER=cairo cargo run
```

## 📖 Using Cartapacio

### 📚 Notebooks

- Open an existing folder with **Open Notebook…** (`Ctrl+O`) or create a new one with **New Notebook…**. A new notebook must not already contain pages.
- Non-hidden folders and `.md` files form one unified page tree. A page `Projects` stores its content in `Projects.md` beside a `Projects/` folder holding its subpages; a folder without a sibling `.md` file is an implicit directory-backed page. Hidden entries, symlinks, and other files are ignored.
- Every sidebar row is an activatable page with the same page iconography and indentation for subpages. Existing pages open in the rendered Read view; selecting a directory-backed implicit page opens an empty draft in Edit view.
- Cartapacio remembers the last notebook and restores window size and maximized state. State lives under `$XDG_STATE_HOME/cartapacio/state.conf` (or `$HOME/.local/state/cartapacio/state.conf`), never inside the notebook.
- At narrow widths the sidebar collapses and remains reachable from the header bar.

### 📖 Reading and Editing Pages

- Existing pages open in the rendered Read view using strict CommonMark; the content area shows only the rendered Markdown body with no separate static title heading, and any visible page title in Read comes from the Markdown content itself (newly created pages include a leading body H1). Use the header bar **Edit** button or `Ctrl+E` to enter Edit view; the button becomes **Done**, and **Done** or `Ctrl+E` flushes pending changes before returning to Read. If flushing fails, Edit stays open with the page banner and **Retry** action.
- In Edit view the page title is an inline text field; Read view never shows an editable title field or a separate static title heading. Commit a new title with Return or by moving focus away to rename the page's `.md` file and same-named folder, update YAML `title`, and rewrite links; press `Esc` to restore the previous title. Renaming does not rewrite an existing body heading. Collisions show an inline error and keep the old filename.
- Untitled pages display placeholders `Unnamed Page 1`, `Unnamed Page 2`, and so on with slug bases such as `unnamed-page-1`; clearing and committing a title renames the page to the next available placeholder. Untitled front matter omits `title`.
- Body edits autosave after a short pause and flush before leaving Edit, switching pages or notebooks, navigating history, or closing the window. `Ctrl+S` flushes immediately; there is no Save button or unsaved-changes dialog. A failed save keeps edits in memory and shows a persistent page banner with **Retry**.
- Opening an implicit page shows an empty editable draft in Edit view titled with the directory name without creating a file until its body or title is edited. New pages and newly created journal entries also open in Edit view with a leading body H1 matching their visible title; existing journal entries open in Read view.
- Saving is atomic, refreshes the `updated` timestamp, and preserves unknown YAML metadata. Existing notes and implicit-draft first saves keep only the user's body content and are not retrofitted with a title heading.
- Choose **Properties** from the Page Menu or any sidebar page-row context menu to edit string `tags` tokens, inspect read-only `Created` and `Updated` timestamps, and, when the **Page Information** capability is enabled, browse its collapsible sections (`What Links Here`, `See Also`, `Related Pages`, and `Page Facts`) computed from the current notebook snapshot. Disabling the capability leaves only the base tags and timestamp properties. Context-menu properties target the clicked page without changing the open editor, page selection, or navigation history; unexpected `tags` shapes stay read-only and unchanged, and tag edits refresh the capability sections in the open dialog without losing tag focus.
- Malformed front matter opens an error placeholder without modifying the file.

### 🗂️ Managing Pages

- Create a page with **New Page** (`Ctrl+N`), either from the header bar or from the empty-notebook placeholder. It immediately creates and opens the next `Unnamed Page N` in Edit view in the notebook root or inside the current page's subpage folder, writes a leading body heading `# Unnamed Page N` while omitting YAML `title`, and focuses the title field. Titled page and journal creation likewise writes `# <visible title>` as the first body line. Type a title to rename the page to a lowercase hyphenated slug; renames update the filename and YAML `title` but do not rewrite the body heading. Use `/` or `\` separators in the title to create nested pages when needed.
- Use the **Page Menu** in the header bar for **Move…**, **Properties**, and **Delete**. Right-click any page row in the sidebar (or press the Menu key / `Shift+F10` on a focused page row) for **New Subpage**, **Rename…**, **Move…**, **Properties**, and **Delete**; edit an open page's title in Edit view or use **Rename…** from the sidebar.
- Moving a page moves its `.md` file and same-named subpage folder together, preserves subpage contents, rejects collisions and moves into itself or its subpages, and updates relative links to the page and all moved descendants.
- Delete snapshots and removes the page content file and its complete subpage folder, and shows a **Page deleted** toast with **Undo** that restores the entire subtree while the toast is active.
- Operations never overwrite another page; validation and collision errors appear inline in the title field or open dialog.

### ✅ Tasks

- Markdown task items use `- [ ]` for pending and `- [x]` or `- [X]` for done. Task-like lines in code blocks are ignored. Task-list parsing and Read-view checkboxes remain part of the Markdown baseline whether or not the Tasks Explorer plugin is enabled.
- The **Tasks Explorer** shell plugin is enabled by default; with it enabled, the header bar **Tasks** toggle shows pending tasks from every page with their source title.
- Disabling **Tasks Explorer** in **Preferences** immediately hides the header toggle and leaves the Tasks view if it is open, restoring the page or placeholder. Markdown task syntax still renders in Read view and remains editable in Edit view.
- Checking a task updates only the checkbox marker through the normal save path; activating a row opens the source page. Malformed or unreadable pages are skipped and reported with a toast.

### 📅 Journal

- Open **Today's Journal** (`Ctrl+J`) or **Journal for Date…** from the main menu.
- Entries are ordinary pages at `Journal/YYYY/MM/YYYY-MM-DD.md` with managed timestamps. Missing folders are created as needed.
- Journal entries behave like any other page for reading, editing, renaming, moving, deleting, and undo.

### 🔗 Links

- Standard inline Markdown links such as `[Other](other.md)` open relative `.md` pages in Read view, including implicit directory pages that open in Edit view when they do not have a `.md` file yet; relative paths must stay inside the notebook.
- `http`, `https`, and `mailto` links open with the system default handler.
- Internal navigation records history with **Back** and **Forward** (`Alt+←` / `Alt+→`), following renamed/moved page paths.
- Renaming or moving a page rewrites relative `.md` destinations for that page and its subpages while preserving unrelated bytes.

### ⚙️ Preferences, Capabilities, and Plugins

- Open **Preferences** from the main menu or press `Ctrl+,` to toggle optional Read-view Markdown capabilities and shell plugins. The dialog is generated from the built-in capability and shell plugin registries, with an accessible switch row per feature in the **Markdown** and **Plugins** groups; unavailable entries appear insensitive with a short reason.
- Preference state is app-wide and persists atomically under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`. It is never stored inside notebook folders, and toggling a capability or plugin never modifies page files.
- All existing optional Markdown capabilities and the **Tasks Explorer** shell plugin are enabled by default. Toggling a capability while a page is open in Read view refreshes it immediately, and toggling a shell plugin applies its entry points immediately without restarting; Edit view always shows raw Markdown source. Disabling every feature restores strict CommonMark plus task-list checkboxes.
- Explicitly saved `false` preferences are preserved across restarts. Unexpected or malformed preferences files fall back to descriptor defaults, unknown capability or plugin identifiers are ignored, and unavailable features keep their requested preference so it applies again once available.
- **Table of Contents** shows a collapsible **Contents** side panel on the right side of the Read view when the page has headings with extractable text and the capability is enabled. Toggle the header **Table of Contents** button to show or hide the panel; at narrow widths it overlays the content. Entries follow document order, include a leading body H1, indent by heading level, keep duplicate headings distinct, and scroll and focus the matching heading with a pointer or Return/Space without changing page selection or history. Pages without headings, the disabled capability, and Edit view hide both the side panel and its toggle.

### ➗ LaTeX Math

- **LaTeX Math** is enabled by default and typesets inline `$...$` and display `$$...$$` formulas in Read view; disable it in **Preferences** to treat the delimiters as ordinary text. Formulas are rendered entirely offline in-process with pure-Rust typesetting and SVG rasterization; no browser, Node.js, or external TeX installation is needed.
- Inline formulas flow with surrounding text and display formulas appear centered between blocks without dollar delimiters. Formulas use the active theme foreground and refresh when the theme, contrast setting, display scale, page content, or capability toggle changes.
- Supported formulas cover common mathematical TeX syntax (fractions, roots, scripts, sums/integrals, Greek symbols, delimiters, matrices, and standard operators). Full LaTeX document compilation, packages, equation numbering, cross-references, and MathML/HTML export are not supported.
- Math delimiters inside code spans or fenced/indented code blocks stay literal code, and escaped dollars such as `\$5` remain text. With the capability disabled, `$...$` and `$$...$$` remain ordinary Markdown text.
- Malformed, unsupported, or oversized formulas fall back to the original TeX source with the concise notice `Formula could not be rendered`, while the rest of the page keeps rendering. Rendering never modifies the note file or writes cache files inside the notebook.

### 🧭 Mermaid Diagrams

- **Mermaid Diagrams** is enabled by default and renders fenced `mermaid` code blocks as diagrams in Read view; disable it in **Preferences** to keep them as code blocks. The info string is trimmed and matched case-insensitively, so ```` ```mermaid ````, ```` ```Mermaid ````, and surrounding whitespace all work; other languages and language-less fences remain ordinary code blocks.
- Diagrams are rendered offline in-process with a pure-Rust Mermaid-to-SVG renderer and the same shared SVG rasterizer used for formulas. No browser, Node.js, or external command is needed, and no image, cache, or derivative files are written inside the notebook.
- Supported diagram types include flowcharts/graphs, sequence diagrams, class diagrams, state diagrams, ER diagrams, pie charts, journey, Gantt, timeline, mindmap, git graphs, requirement diagrams, C4, Sankey, quadrant charts, and other standard Mermaid headers supported by the bundled renderer. Unsupported or malformed syntax falls back to the original fenced code block plus the concise notice `Diagram could not be rendered` without stopping the rest of the page.
- Rendered diagrams use active theme foreground, background, and contrast colors, rasterize at the active device scale, fit within the readable content width without horizontal overflow, expose an accessible diagram label/description, remain non-focusable so keyboard scrolling continues past them, and refresh when content, capability, theme, or scale changes.
- With the capability disabled or in Edit view, the original fenced Mermaid source remains a normal code block or editable Markdown text.

### 🧾 Page Information

- **Page Information** is enabled by default and adds collapsible Page Information sections to the **Properties** dialog; disable it in **Preferences** to leave only the base Tags, Created, and Updated properties. Read view never renders a Page Information panel, toggle, or page-extra box before or after the Markdown body, and Edit view never shows it either.
- When enabled, Properties shows a collapsible `Page Information` group with `What Links Here`, `See Also`, `Related Pages`, and `Page Facts` in that order, plus concise accessible empty-state messages when a link or related-page section has no entries.
- `What Links Here` lists distinct other pages with valid internal links resolving to the targeted page, sorted by display title; self-links, duplicate links, external links, broken links, and escaping links are ignored. `See Also` lists distinct outgoing internal targets in first-appearance order, ignoring external, broken, escaping, code-block, inline-code, and image destinations. Implicit directory pages are matched through their sibling `.md` path using the same link rules as normal navigation.
- `Related Pages` lists distinct other pages sharing at least one string tag, ordered by shared-tag count then display title; pages with unexpected tag shapes are skipped. `Page Facts` shows the display title, notebook-relative path, tags (or a clear missing/unsupported indication), managed or fallback timestamps, heading count, and body word count.
- All page information is derived in memory from the current notebook snapshot each time Properties opens and is refreshed after tag changes inside the dialog, so reopening reflects recent note, link, tag, rename, move, delete, and restore changes. It never creates a manifest, index, cache, or new front matter field and never modifies any note; malformed or unreadable notes are skipped without preventing the dialog or its base properties from rendering.
- Page entries are keyboard- and pointer-activatable: activating one closes Properties and opens that page in Read view through the normal navigation flow, updating sidebar selection and history. The dialog uses native expander controls with accessible names, expanded-state exposure, logical focus order, and a scrolled content area for long pages.

### 🧩 Adding a Markdown Capability

Capabilities and shell plugins are compile-time, in-repository modules; there is no dynamic loading, external plugin files, or plugin ABI.

1. Create a UI-independent module under `src/capabilities/` implementing the `Capability` trait from `src/capabilities/mod.rs`. Core capability modules must not depend on GTK widgets or app code.
2. Return a `CapabilityDescriptor` with a stable kebab-case identifier, label, description, default state, and availability. Override only the contribution hooks the capability needs: parser options, declarative preview elements with fallback content, structured side-panel content rendered beside the Read view, or structured page-detail sections rendered generically in the Properties dialog.
3. Add the module to `src/capabilities/mod.rs` and register exactly one entry in the static `CAPABILITIES` list. The generated Preferences dialog, preference persistence, feature resolution, and validation tests pick it up automatically.
4. Keep capability behavior declarative and UI-independent, add unit tests for its descriptors and contributions (including disabled behavior), and document user-facing syntax and fallback behavior in this README. Run the full verification suite below before submitting.

### 🔌 Adding a Shell Plugin

1. Create a UI-independent module (or descriptor implementation) under `src/plugins.rs` implementing the `ShellPlugin` trait and returning a `ShellPluginDescriptor` with a stable kebab-case identifier, label, description, default enabled state, and availability. Core plugin modules must not depend on GTK.
2. Register exactly one entry in the static `SHELL_PLUGINS` list. The generated **Plugins** preferences group, preference persistence, validation tests, and `ShellPluginSet` activation queries pick it up automatically.
3. Keep the plugin's shell integration in `src/app/` gated by the resolved `ShellPluginSet` so disabling it hides entry points and leaves any active view cleanly without modifying notes.
4. Add unit tests for the descriptor, validation, and activation state, then run the full verification suite below before submitting.

## 📝 Note Format

Each note is a UTF-8 `.md` file with optional YAML front matter:

```markdown
---
title: Welcome
created: 2026-12-14T10:00:00+00:00
updated: 2026-12-14T10:00:00+00:00
tags:
  - ideas
---

# Welcome

Body text.
```

- Managed fields are `title`, `created`, and `updated` (RFC 3339). `title` is written only when a page has a non-empty title; untitled pages omit it. `created` is kept and `updated` is refreshed on save.
- Newly created pages from page or journal creation flows begin their Markdown body with a level-one heading using the visible title or placeholder ID (for example `# Welcome` or `# Unnamed Page 1`), followed by the body. Renaming updates the filename and YAML `title` without rewriting that heading. Existing note files and implicit directory drafts materialized on first save keep their body unchanged and are not retrofitted with an automatic heading.
- `tags` is recognized as an editable list of string tags when it is a YAML sequence of strings; other `tags` shapes are preserved untouched.
- Unknown YAML keys and values are preserved; comments and scalar formatting may be reserialized.
- A plain `.md` file without front matter loads with its file stem as the title and is rewritten with managed front matter only when saved.
- Malformed YAML or invalid managed fields produce an error and never overwrite the file.
- Markdown follows strict CommonMark. CamelCase words and bare URLs remain plain text.
- Read view renders only the Markdown body with no separate static title heading; sidebar labels and the window title still use the resolved display title, and Edit view keeps its inline title field.

## 🛠️ Development

The repository includes an Ubuntu 26.04 dev container with Rust, the GTK4/libadwaita dependencies, OpenCode, OpenSpec, and access to the host desktop session. Open it with VS Code Dev Containers or the `@devcontainers/cli` CLI.

UI-independent logic lives in `src/lib.rs` modules with unit tests; GTK UI code lives in `src/app.rs` and `src/app/`. Code style is enforced by `rustfmt.toml` and strict Clippy lints in `Cargo.toml`. All repository content—code, docs, configs, and OpenSpec artifacts—is written in English.

Run the full verification suite from the project root before submitting a change:

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
openspec validate --all --strict
```

All commands must exit with status code 0.

`cargo test` includes a repository-wide source-size lint (`tests/source_file_length.rs`) that fails if any Rust source file exceeds 1000 lines, ignoring `.git/`, `target/`, and local `tmp/` scratch directories. Split large modules along cohesive responsibilities before reaching the limit.

### 📚 API Documentation

Cartapacio documents its Rust code with rustdoc comments in the source files. Build private-item API documentation and open it in a browser with:

```bash
cargo doc --no-deps --document-private-items --open
```

Run the warning-free documentation check—catching broken intra-doc links and rustdoc warnings—as part of verification:

```bash
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
```

Documentation examples in core modules run as doctests through `cargo test` (or `cargo test --doc` to run only doctests).

### Manual UI Verification

Some GTK interactions depend on the host compositor, theme, and accessibility stack. When changing **Preferences**, **Properties**, or the **Table of Contents** side panel, run `GSK_RENDERER=cairo cargo run` and verify:

- **Preferences:** toggling capabilities updates the open Read view immediately; opening Properties afterwards reflects the new capability state and Page Information sections without restarting or modifying notes.
- **Properties:** opening from the Page Menu targets the open page, while every sidebar context-menu entry targets the clicked page without changing the open editor, selection, or history. Focus starts on the Tags field, Esc closes the dialog, Return/Space on page entries closes it and opens the target page, and editing tags refreshes related pages and Page Facts without losing tag focus. Implicit directory pages show empty tags and timestamps, and adding a tag creates their content file.
- **Table of Contents side panel:** with headings and the capability enabled, the right-hand panel and header toggle appear; toggling hides or shows the panel with its pressed state exposed, pointer clicks and Return/Space on entries scroll and focus the matching heading (including duplicate headings), and long lists scroll independently. Pages without headings, the disabled capability, and Edit view hide both the panel and its toggle while Edit remains raw Markdown.
- **Accessibility:** repeat the checks with high-contrast mode and large text enabled, confirming focus indicators, indentation, labels, and contrast remain readable.

## 🤝 Collaborating

Contributions are welcome! To keep changes smooth and reviewable:

1. **Start with an issue or discussion** for bugs, ideas, and larger changes so the approach can be agreed on first.
2. **Use OpenSpec** for new features or behavior changes. Proposals live under `openspec/changes/` and include Mermaid diagrams showing SOLID/DRY/KISS design, spec deltas, and a task list ending with a refactoring task verified by the strict checks.
3. **Keep UI changes consistent** with the GNOME Human Interface Guidelines and existing libadwaita patterns, including keyboard access, focus order, labels, and light/dark and high-contrast support.
4. **Add tests** for UI-independent logic and run the full verification suite above.
5. **Write clear commits and pull requests** explaining what changed and why, with screenshots for visible UI changes when possible.

By participating, you agree to be respectful and constructive; harassment or exclusionary behavior is not tolerated.

## 📄 License

Cartapacio is free and open-source software released under the [MIT License](LICENSE).

Copyright © 2026 Cartapacio Contributors.
