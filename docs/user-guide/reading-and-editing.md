---
title: Reading and Editing Pages
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T05:07:03+00:00
tags:
  - documentation
  - user-guide
---

# Reading and Editing Pages

- Existing pages open in the rendered Read view using strict CommonMark; the content area shows only the rendered Markdown body with no separate static title heading, and any visible page title in Read comes from the Markdown content itself (newly created pages include a leading body H1). Use the header bar **Edit** button or `Ctrl+E` to enter Edit view; the button becomes **Done**, and **Done** or `Ctrl+E` flushes pending changes before returning to Read. If flushing fails, Edit stays open with the page banner and **Retry** action.
- Read view uses a centered column with a comfortable line length, relaxed body leading, and a restrained heading hierarchy built on the system sans-serif font, while code uses the system monospace font. H1–H3 scale in distinct steps with bold weight, H4–H6 stay at body scale and remain distinct by weight and heading ink; **Automatic** uses colorblind-safe blue-tinted headings in light and dark styles while named color themes use their selected heading palette. Emphasis follows GNOME HIG by avoiding italic and oblique faces, using medium weight and secondary ink distinct from bold strong text. The column scales with system large-text settings, while Edit view keeps a wider source-editing width.
- Read view derives its semantic palette from the app-wide color theme selected in **Preferences → Color Theme** (default **Automatic**). **Automatic** follows the active system Adwaita light or dark style and runtime background, foreground, and accent colors with colorblind-safe semantic roles: neutral ink and secondary text, blue-tinted headings, the theme link accent, subtle inline-code and code-block surfaces, semantic syntax token colors, red/green task markers, and structural rules. Named themes style the complete Read-view page—including page background, body and secondary ink, headings, links, rules, inline code, code blocks, tasks, and syntax tokens—and apply the page background across the whole rendered Read view including margins and empty space. Their fixed light or dark polarity also switches the whole application through libadwaita: **GitHub Light**, **IDLE New**, **Solarized Light**, **Gruvbox Light**, and **One Light** use the light style, while **Monokai**, **Dracula**, **GitHub Dark**, **IDLE Dark**, **Solarized Dark**, **Gruvbox Dark**, and **One Dark** use the dark style, with sidebar, header bar, dialogs, and Edit view keeping native Adwaita colors for that polarity. **IDLE New** and **IDLE Dark** reflect Python IDLE's light and dark editor palettes; Solarized, Gruvbox, and One follow their classic light and dark schemes. Every color theme keeps contrast-checked colors against its active page or code surface, and switching themes re-renders an open Read view immediately without changing note files. Fenced code tagged with a supported language (`rust`, `python`, `javascript`/`typescript`, `json`/`jsonc`, `yaml`, `toml`, `bash`, `c`, `c++`, `java`/`kotlin`, `go`, `sql`, or `ruby`) uses distinct keyword, type, function, string, number, and comment colors; **Automatic** uses colorblind-safe blue, orange, purple, vermillion, and bluish-green anchors, while named themes use their theme tokens, with keywords also semibold. Language-less, indented, or unknown-language code falls back to plain monospace on the same surface without changing any source text. Links stay underlined, code spans use a subtle inline surface, code blocks use a full rectangular surface around the whole block, quotes use an inset vertical rule, list markers use secondary ink with hanging indentation, and thematic breaks render as horizontal rules. In high-contrast mode the selected color theme is ignored and decorative tints, theme page backgrounds, heading colors, syntax colors, code-block surfaces, and task marker colors flatten to the active system foreground and background while weight, underlines, shapes, borders, monospace, and structural rules keep content distinguishable without relying on color alone. Inline and display LaTeX math and Mermaid diagrams share the Read-view palette, typography scale, and system UI font—including the named theme page background—and inline formulas align to the surrounding text baseline.
- In Edit view the page title is an inline text field; Read view never shows an editable title field or a separate static title heading. Commit a new title with Return or by moving focus away to rename the page's `.md` file and same-named folder, update YAML `title`, and rewrite links; press `Esc` to restore the previous title. Renaming does not rewrite an existing body heading. Collisions show an inline error and keep the old filename.
- Untitled pages display placeholders `Unnamed Page 1`, `Unnamed Page 2`, and so on with slug bases such as `unnamed-page-1`; clearing and committing a title renames the page to the next available placeholder. Untitled front matter omits `title`.
- Body edits autosave after a short pause and flush before leaving Edit, switching pages or notebooks, navigating history, or closing the window. `Ctrl+S` flushes immediately; there is no Save button or unsaved-changes dialog. A failed save keeps edits in memory and shows a persistent page banner with **Retry**.
- Opening an implicit page shows an empty editable draft in Edit view titled with the directory name without creating a file until its body or title is edited. New pages and newly created journal entries also open in Edit view with a leading body H1 matching their visible title; existing journal entries open in Read view.
- Saving is atomic, refreshes the `updated` timestamp, and preserves unknown YAML metadata. Existing notes and implicit-draft first saves keep only the user's body content and are not retrofitted with a title heading.
- Choose **Properties** from the Page Menu or any sidebar page-row context menu to edit string `tags` tokens, inspect read-only `Created` and `Updated` timestamps, and, when the **Page Information** capability is enabled, browse its collapsible sections (`What Links Here`, `See Also`, `Related Pages`, and `Page Facts`) computed from the current notebook snapshot. Disabling the capability leaves only the base tags and timestamp properties. Context-menu properties target the clicked page without changing the open editor, page selection, or navigation history; unexpected `tags` shapes stay read-only and unchanged, and tag edits refresh the capability sections in the open dialog without losing tag focus.
- Malformed front matter opens an error placeholder without modifying the file.

## Code Highlighting Example

With **Automatic** selected, Read view highlights this fenced `rust` block with the colorblind-safe syntax palette: keywords appear in blue and semibold, types in reddish purple, functions in orange, strings in bluish green, numbers in vermillion, and comments in secondary ink. Named color themes instead use their own contrast-checked syntax tokens on the selected code-block surface.

```rust
// Count the pages in a tiny notebook.
fn greet(title: &str, pages: usize) -> String {
    let label: &str = "notebook";
    format!("{title} has {pages} {label} pages")
}

fn main() {
    let total: usize = 42;
    println!("{}", greet("Cartapacio", total));
}
```

See also: [Note Format](../note-format.md), [Table of Contents](table-of-contents.md), and [Page Information](page-information.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
