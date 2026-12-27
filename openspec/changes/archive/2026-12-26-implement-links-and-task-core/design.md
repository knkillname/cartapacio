# Design

## Context

Link classification is shared by Read view styling, Edit Ctrl+Click, Page Information, and activation. Rewrites must preserve exact bytes outside destination ranges and leave referencing notes unchanged when writes fail.

## Decisions

- One async classifier over StorageAdapter checks external schemes (`http`, `https`, `mailto`), lexical containment, ignored folders, symlink crossings, marker validity, pending directories, and missing `.md` drafts. It returns both presentation state and activation action.
- Destination offsets come from mdast link/image node source ranges plus a small inline destination parser (`](<dest>` or `](dest`), and replacements apply from the end of the body backwards so earlier offsets remain valid. Labels, titles, formatting, and unrelated links stay byte-identical.
- Rewrite target resolution is lexical against the old note path (remapped from new path for moved subtrees), matching the reference behavior; notes in ignored folders are skipped; write failures are collected as `{notePath, message}` and the referencing note is left unchanged.
- `NavigationHistory` stores at most 50 paths, drops forward entries on push, deduplicates pushes of current, and remaps moved subtree paths.
- Tasks use parser-reported task list markers so fenced code is ignored; completion validates the exact `[ ]` marker range and saves through atomic writes.
- Location targets include pending pages and use the shared `normalizeText` accent-folding helper for suggestions/ranking.

## Diagram

```mermaid
classDiagram
    class LinkClassifier {
      +classifyLink()
      +resolveLink()
    }
    class LinkRewriter {
      +rewriteLinks()
      +rewriteAssetLinks()
      +relativeLinkPath()
    }
    class NavigationHistory {
      +push()
      +back()
      +forward()
      +remapForPageMove()
    }
    class TaskCore {
      +extractTasks()
      +collectPendingTasks()
      +completeTask()
    }
    class Location {
      +collectLocationTargets()
      +suggestLocations()
      +resolveLocationInput()
    }
    LinkRewriter --> LinkClassifier : lexical target checks
    TaskCore --> LinkClassifier : navigation uses history
    Location --> LinkClassifier : normalizes titles/paths
```

One classifier and one destination rewrite engine serve rendering, activation, history, and backlinks so resolution rules cannot drift (DRY/SRP/KISS).

## Risks

- CommonMark destination escapes/angle brackets are handled in a focused parser with tests for titled links, images, and unrelated bytes.
- Rewrite failures after partial multi-note updates follow reference semantics: successful notes stay updated, failed notes remain unchanged and are reported.
