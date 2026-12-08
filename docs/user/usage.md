# 🧭 Usage

:::{admonition} ⚡ TL;DR
Use the sidebar to browse, the header to search, and the edit toggle to change
a page. Cartapacio saves as you type and keeps links up to date when you rename
or move pages.
:::

## 🗂️ How a Wiki Folder is organized

```{mermaid}
flowchart LR
  Vault["📁 Wiki Folder"] --> Sections["📂 Sections"]
  Vault --> Pages["📄 Pages"]
  Pages --> Children["📄 Child pages"]
  Pages --> Assets["📎 Attachments"]
  Pages --> Links["🔗 Links between pages"]
```

| Part | What it means |
| --- | --- |
| 📁 Wiki Folder | The folder you open with **Open Folder** or `--vault` |
| 📂 Section | A folder of related pages |
| 📄 Page | A Markdown file with a small front-matter header |
| 📎 Attachment | A file stored beside the pages that use it |
| 🔗 Link | A Markdown link that Cartapacio resolves and updates |

## 👀 Browse and read

1. Select a section or page in the sidebar.
2. Read the page in the preview pane.
3. Use the breadcrumb to move back to a parent section.
4. Use the back and forward buttons to revisit pages.

The preview renders CommonMark, tables, task lists, and fenced code. Links to
other pages open inside Cartapacio; web and mail links open in the default
application. Relative links resolve from the page's own folder, so a link such
as `../Projects/Roadmap.md` reaches a page in another section. Root-style links
such as `/Projects/Roadmap.md` resolve from the Wiki Folder root.

If a page link points to a page that does not exist yet, activating it creates
the page at that path with the standard header and an H1, then opens it in
**Edit**. A broken link to a non-page path still shows a “Page not found” toast.

## ✏️ Edit a page

1. Turn on the **Edit** toggle.
2. Change the Markdown in the editor.
3. Keep typing; the page saves automatically after a short pause.
4. Turn the toggle off to return to the preview.

While editing, a **Discard** button appears in the header. It abandons the whole
edit session: the page returns to the document it had when editing began. If you
created the page from a missing link during that session, Discard deletes the
new page and returns to the page you came from.

:::{warning}
If the file changes on disk while you are editing, Cartapacio warns you before
overwriting it. Read the banner and choose how to continue.
:::

:::{admonition} 🔍 In detail
If a save fails, the editor keeps your text and shows a retry path. Fix the
filesystem problem, such as a read-only file or a removed folder, and retry the
save.
:::

## 🛠️ Create, rename, move, and delete

| Action | How |
| --- | --- |
| Create a page | Use **New Page** in the header or the section menu |
| Create a child page | Use **New Page** on an existing page |
| Rename a page | Open the page menu and choose **Rename Page** |
| Move a page | Open the page menu and choose **Move Page** |
| Delete a page | Open the page menu and choose **Delete Page** |

Renaming and moving update managed links for you. Deleting asks for
confirmation, and the completion toast offers **Undo** while it is visible.

## 🔎 Search

1. Open the search button in the header.
2. Type a word or phrase.
3. Press Enter or select a result to open the page.

Search covers page titles and bodies. Results update as you type, and the index
is stored outside the Wiki Folder.

## 📎 Attach files

1. Open the page that should own the attachment.
2. Use the attachment action to add a file.
3. Insert the generated link in the Markdown body.

Attachments live in the page namespace, so they travel with the page when you
move it.

## 🦸 Try the Don Quixote example

The bundled example is a complete Wiki Folder with 22 pages:

- Start at **Home** for the state of the house and the week's duties.
- Follow **Projects** for decision pages, status tables, and checklists.
- Open **People → Sancho Panza** to see a page namespace and an attachment.
- Browse **Books**, **Chronicles**, and **Places** for linked narrative pages.

Run `hatch run example` to open a disposable copy, or
`hatch run cartapacio --vault examples/quixote` to read the checked-in copy.

:::{admonition} 📌 Remember
The example is a real Wiki Folder. Anything you change in the disposable copy
disappears when you reset it; the checked-in copy is meant for reading.
:::
