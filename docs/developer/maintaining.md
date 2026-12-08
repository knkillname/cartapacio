# 🔄 Maintenance

:::{admonition} ⚡ TL;DR
Update the documentation after every `openspec-apply`, then update the changelog
after every `openspec-archive`. The docs explain behavior; the changelog
explains the benefit to end users.
:::

## 🗓️ Update rhythm

```{mermaid}
flowchart LR
  Apply["openspec-apply"] --> Docs["Update affected docs"]
  Docs --> Build["hatch run docs"]
  Build --> Archive["openspec-archive"]
  Archive --> Changelog["Update CHANGELOG under Unreleased"]
```

| Trigger | Action | Where |
| --- | --- | --- |
| `openspec-apply` | Document new or changed user and developer behavior | `docs/user/`, `docs/developer/` |
| `openspec-archive` | Record user-visible changes in plain language | `CHANGELOG.md` |

## 📝 Changelog for end users

Write each entry for someone who uses Cartapacio, not for someone who reads the
source code.

| ✅ Write this | ❌ Not this |
| --- | --- |
| Search opens the highlighted result when you press Enter. | Refactored SearchController and raised pytest coverage. |
| Deleted pages can be restored from the completion toast. | Added a LinkRewriter rollback log. |
| Pages with a newer schema open read-only with an explanation. | Added SchemaGuard to the repository adapter. |

Rules:

- Describe what the user can now do, see, or rely on.
- Use plain language, present tense, and short sentences.
- Name the visible surface: page, dialog, search, preview, or package.
- Leave out internal-only work such as tests, tooling, and refactors.
- Describe security fixes by user impact and required action.
- Put the entry under `Unreleased` and the correct category.

:::{admonition} 💡 Tip
Ask yourself: “Would a person who never opens a terminal notice this?” If not,
it probably does not belong in the changelog.
:::

## 📚 Documentation checklist

Before archiving a change:

- [ ] Update the affected user guide page for visible behavior.
- [ ] Update the developer guide page for commands, tests, or packaging.
- [ ] Refresh tables, lists, Mermaid diagrams, and admonitions.
- [ ] Check every new heading starts with an emoji.
- [ ] Add or update links between pages.
- [ ] Run `hatch run docs` and fix every warning.

:::{admonition} ⚠️ Warning
The Sphinx build treats warnings as errors. A broken link or a missing toctree
entry fails `hatch run ci`, so fix the source instead of relaxing the build.
:::

:::{admonition} 🔍 In detail
`openspec/config.yaml` repeats both rules as apply and archive guidance. The
documentation contract tests also assert that this page and the guidance stay
present, so a future change cannot quietly drop the rhythm.
:::

:::{admonition} 📌 Remember
Documentation is part of the change, not a follow-up. If a behavior is worth
testing, it is worth one sentence in the guide.
:::
