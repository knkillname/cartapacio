# Cartapacio examples

## Don Quixote's cartapacio

`quixote/` is a complete Wiki Folder written in the voice of Don Quixote. It is
set in 1614, after his return from Barcelona, while he writes his own account to
correct the false chronicle of Avellaneda. The example is meant to be opened,
browsed, edited, and broken without consequences.

It contains 22 pages and one attachment:

- **Projects** — a windmill inspection, a second island for Sancho, Dulcinea's
  disenchantment, and the recovery of the burned library.
- **People** — Don Quixote, Sancho Panza, Dulcinea, and Rocinante. Sancho owns a
  page namespace with his daily log, a letter to Teresa, and a proverb
  collection.
- **Books** — notes on *Amadis de Gaula*, *Tirant lo Blanc*, and *La Galatea*,
  plus a winter reading queue.
- **Chronicles** — the first sally, the windmills, the sheep-armies, and the
  Cave of Montesinos.
- **Places** — La Mancha, the Sierra Morena, and Barcelona.

## Open it

Open a disposable copy from the repository root:

```console
hatch run example
```

This copies the example to `/tmp/cartapacio-example` and starts Cartapacio with
that copy. Run it again to reset the example to its original state.

To read and edit the checked-in copy directly:

```console
hatch run cartapacio --vault examples/quixote
```

## Guided tour

1. Start at **Home**. It is the dashboard: the state of the house, open
   projects, the household, and the week's duties.
2. Follow **Projects → Inspection of the Windmills**. Notice the status line,
   the findings table, and the task list. Follow the chronicle link at the
   bottom to see the same event told as a story.
3. Open **Projects → A Second, Better Island for Sancho**. It shows how a page
   can hold a decision table, a curriculum, a checklist, and the governor's
   ledger. The ledger uses display equations for the treasury and bread, inline
   equations in the prose, and two diagrams of the Barataria administration.
4. Open **Projects → The Disenchantment of Dulcinea**. Its clerk also keeps the
   lash arithmetic, including the daily rate and the unfortunate denominator.
5. Open **People → Sancho Panza**. This is a page with a namespace: it owns the
   `SanchoPanza/` directory. Open **Sancho's daily log**, **Letter to Teresa
   Panza**, and the **Proverbs** attachment.
6. Notice the generated **Contents** list on the longer pages, including Home,
   Sancho's page, the governor's project, and the chronicles.
7. Browse **Books**, **Chronicles**, and **Places**. The pages link to each
   other with relative links; one page uses a root-style `/Home.md` link. Home,
   the windmill chronicle, the first sally, and La Mancha each include a Mermaid
   diagram. Use **Expand** for a resizable viewer with zoom, fit, and
   drag-to-pan controls.
8. Open the **Categories** menu, or use the category filter in search. Pages
   carry descriptions, categories, tags, and aliases in their front matter, and
   the category views are built without writing files into the Wiki Folder.
9. Search for `windmill`, `Sancho`, or a word that appears only in a page's
   description to see metadata in results.
10. Switch to edit mode and change a sentence. Add a child page, rename a page,
    or attach a file. Because `hatch run example` works on a copy, nothing you do
    touches the repository.
11. Open **Preferences** to change the appearance, or resize the window to see
    the narrow layout.

## What it demonstrates

| Feature | Where to look |
| --- | --- |
| Sections and nested pages | `Projects/`, `People/`, `Books/`, `Chronicles/`, `Places/` |
| Page namespace | `People/SanchoPanza.md` with `People/SanchoPanza/` |
| Attachment | `People/SanchoPanza/proverbs.txt` |
| Relative links | Most pages |
| Root-style link | `Places/Barcelona.md` → `/Home.md` |
| Tables | `Home.md`, `Projects/`, `Books/`, `Chronicles/` |
| Task lists | `Home.md`, `Projects/`, `People/SanchoPanza/DailyLog.md` |
| Blockquotes | `People/DonQuixote.md`, `Books/AmadisDeGaula.md` |
| Long-form narrative | `Chronicles/` |
| Display and inline equations | `Projects/SanchoGovernorship.md`, `Projects/DulcineaDisenchantment.md`, `Books/ReadingQueue.md` |
| Mermaid diagrams | `Home.md`, `Projects/SanchoGovernorship.md`, `Chronicles/Windmills.md`, `Chronicles/FirstSally.md`, `Places/LaMancha.md` |
| Table of contents | Long pages with `toc: true`, such as `Home.md` and `Projects/SanchoGovernorship.md` |
| Descriptions, categories, and tags | Every page; browse them from **Categories** and search |
| Aliases | `People/SanchoPanza.md`, `People/DulcineaDelToboso.md`, `Places/LaMancha.md` |

The front-matter timestamps use 1605 and 1614 to fit the fiction, but they are
fixed so the example stays deterministic. The text is original and written for
this example; it is not a substitute for the novel.
