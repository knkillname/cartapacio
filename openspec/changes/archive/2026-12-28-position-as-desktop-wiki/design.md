# Design

## Context

Cartapacio already has the features users expect from a personal wiki: plain-folder Markdown pages, relative links, backlinks and related pages in Properties, full-notebook search, tags, journal/project workflows, and a desktop GNOME-inspired interface. The current wording emphasizes “notebook” and “note” rather than the broader wiki positioning.

## Goals / Non-Goals

**Goals:**

- Clearly present Cartapacio as a calm, personal desktop wiki in the README hero, docs landing pages, package metadata, desktop launcher, and Debian package description.
- Keep the local-first, folder-based Markdown promise and existing feature terminology (notebook workspace, pages, capabilities, plugins) accurate.
- Keep the localized desktop metadata complete in all shipped locales and keep all documentation/installer contracts green.

**Non-Goals:**

- Renaming application features, settings labels, persistence formats, or the built-in `Notebook` domain terminology.
- Changing runtime behavior, specs, or installer commands.
- Adding network or collaborative wiki features.

## Decisions

### Positioning phrase and copy

Use the English phrase **personal desktop wiki** prominently in the README tagline, opening paragraph, folder section, docs home, installation guide, development guide, package descriptions, and desktop/Debian metadata. Keep the existing “calm, local-first Markdown” qualities as supporting traits so the product remains concrete and approachable.

### Screenshot alignment

Recapture the README screenshot from the real app with a fixture page whose copy says “Your personal wiki is just a folder of plain Markdown files” and whose heading/table remain visually appealing. This keeps the visual asset consistent with the updated README positioning.

### Metadata and localization

Update desktop `Comment` to `Personal desktop wiki for local Markdown pages` and add `wiki` to desktop `Keywords`. Update `po/cartapacio.pot` and each shipped `.po` catalog (`es`, `fr`, `de`, `pt_BR`, `it`) with complete translations, and add the positioning term to `docs/development/translation-glossary.md`. Update package descriptions in `package.json`, generated release `package.json`, and `packaging/debian/control.in`.

Alternative considered: changing only the README headline. Rejected because desktop launchers, package metadata, docs home, and release artifacts would still announce the older notebook-only positioning.

### Diagram

```mermaid
classDiagram
  class PublicPositioning {
    +readmeTagline()
    +docsLandingCopy()
    +screenshotAltText()
  }
  class ReleaseMetadata {
    +packageJsonDescription()
    +desktopCommentAndKeywords()
    +debianDescription()
  }
  class LocalizationCatalogs {
    +potTemplate()
    +fiveShippedLocales()
    +glossaryTerms()
  }
  class VerificationContracts {
    +readmeAssertions()
    +desktopCatalogAssertions()
    +i18nCheck()
  }
  PublicPositioning --> ReleaseMetadata : consistent wording
  ReleaseMetadata --> LocalizationCatalogs : translatable strings
  PublicPositioning --> VerificationContracts : validated
  LocalizationCatalogs --> VerificationContracts : validated
```

The design follows **SOLID** by separating public copy, release metadata, and localization concerns; **DRY** by updating the canonical metadata strings and catalogs once; and **KISS** by preserving the existing product domain vocabulary while changing only public positioning and its translations.

## Risks / Trade-offs

- [Changing desktop `Comment`/`Keywords` can stale gettext catalogs] → Update template and all five shipped locales together and run `scripts/i18n.sh check`.
- [README/docs contract tests depend on specific links and headings] → Update affected assertions for the new wiki wording while preserving required links/install commands.
- [Screenshot copy could conflict with the new positioning] → Recapture with aligned fixture copy and check the image.
