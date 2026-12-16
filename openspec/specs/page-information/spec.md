# page-information Specification

## Purpose

Provides an opt-in Read-view page information capability that surfaces backlinks, outgoing internal links, tag-related pages, and page facts without modifying note files.

## Requirements

### Requirement: Toggleable page information capability
The `page-information` capability MUST be registered enabled by default, appear in Preferences as `Page Information` with a description of the Read-view information panel, and show the collapsible page information panel in Read view only while enabled.

#### Scenario: Enabled panel appears in Read view
- **WHEN** the capability is enabled and a page is open in Read view
- **THEN** Read view shows a collapsible `Page Information` section with the available page information subsections

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `page-information` capability resolves active and its Preferences switch is on

#### Scenario: Disabled panel is absent
- **WHEN** the capability is disabled
- **THEN** Read view shows no page information panel or toggle

#### Scenario: Edit view hides panel
- **WHEN** the user enters Edit view
- **THEN** the page information panel is hidden and raw Markdown remains editable

#### Scenario: Toggling capability updates the open page
- **WHEN** the user enables or disables the capability while a page is open in Read view
- **THEN** the panel appears or disappears without restarting the application or modifying the note

### Requirement: What Links Here backlinks
The panel MUST list distinct other notebook pages containing valid internal Markdown links that resolve to the open page using existing relative link rules, sorted by display title, excluding the open page itself, duplicate source pages, external links, and broken or escaping links.

#### Scenario: Backlink page is listed
- **WHEN** another page contains a valid relative Markdown link to the open page
- **THEN** that other page appears in the `What Links Here` section with its display title

#### Scenario: Multiple links from one page appear once
- **WHEN** another page links to the open page twice
- **THEN** that source page appears once in `What Links Here`

#### Scenario: External and broken links are ignored
- **WHEN** pages contain external links, broken relative links, or escaping links that resemble links to the open page
- **THEN** those pages do not appear in `What Links Here` because of those links

#### Scenario: Implicit directory links count as backlinks
- **WHEN** another page links to an implicit directory page through its sibling `.md` path
- **THEN** opening that implicit directory page in Read view lists the linking page under `What Links Here`

#### Scenario: Activating a backlink opens that page
- **WHEN** the user activates a page entry in `What Links Here` by click or keyboard
- **THEN** that page opens in Read view through the normal navigation flow and becomes the selected sidebar page

### Requirement: See Also outgoing internal links
The panel MUST list distinct internal notebook page targets linked from the open page's Markdown body in first-appearance order, excluding external, broken, or escaping links and duplicate targets, and MUST open the target page when an entry is activated.

#### Scenario: Outgoing links preserve first-appearance order
- **WHEN** the open page links to page B and later to page A and later to page B again
- **THEN** `See Also` lists B then A once each

#### Scenario: Broken and external links are omitted
- **WHEN** the open page contains external links and unresolved relative links
- **THEN** those destinations do not appear in `See Also`

#### Scenario: Activating an outgoing link entry opens the page
- **WHEN** the user activates an entry in `See Also` by click or keyboard
- **THEN** the target page opens in Read view through the normal navigation flow

### Requirement: Related Pages by shared tags
The panel MUST list distinct other notebook pages sharing at least one string tag with the open page, ordered by number of shared tags descending and then display title, and MUST omit pages with no shared tags or pages whose tags are not a sequence of strings.

#### Scenario: Related Pages are ordered by shared tags
- **WHEN** one other page shares two tags with the open page and another shares one tag
- **THEN** `Related Pages` lists the two-tag page before the one-tag page with ties ordered by display title

#### Scenario: No shared tags yields an empty state
- **WHEN** the open page has no tags or no other page shares a tag with it
- **THEN** `Related Pages` shows a concise empty message and no entries

#### Scenario: Unexpected tags shape is ignored safely
- **WHEN** another page has a scalar or mapping `tags` value instead of a list of strings
- **THEN** that page is not matched as a related page and its metadata is not modified

#### Scenario: Activating a related page opens it
- **WHEN** the user activates a page entry in `Related Pages` by click or keyboard
- **THEN** that page opens in Read view through the normal navigation flow

### Requirement: Read-only page facts
The panel MUST display read-only page facts for the open page: display title, notebook-relative path, string tags, managed created and updated timestamps when present, Markdown heading count, and body word count.

#### Scenario: Page Facts show available information
- **WHEN** a page with title, path, tags, timestamps, headings, and body text is open in Read view
- **THEN** the `Page Facts` section shows each of those values with readable labels

#### Scenario: Missing optional metadata is handled
- **WHEN** a page has no tags or no managed timestamps in front matter
- **THEN** the `Page Facts` section omits or indicates the missing values without failing

#### Scenario: Plain Markdown page facts
- **WHEN** a plain `.md` page without front matter is open in Read view
- **THEN** page facts use the existing fallback display title and filesystem timestamps without writing front matter to the file

### Requirement: Derived information stays in memory
Page Information MUST be derived from the current notebook files in memory and MUST NOT add front matter fields, manifests, indexes, or other files to the notebook or modify any note while computing or activating entries.

#### Scenario: Notebook files stay unchanged
- **WHEN** the user opens pages with the capability enabled and activates backlink, see-also, or related-page entries
- **THEN** no note file or notebook folder gains new files or metadata changes from the panel

#### Scenario: No persistent index is created
- **WHEN** the panel computes backlinks and related pages across the notebook
- **THEN** the information exists only in memory for the current notebook snapshot

### Requirement: Page Information refreshes with notebook changes
The panel MUST refresh when the open page changes, when its content or tags change, when links or tags in other notes change, and when notes are created, renamed, moved, deleted, or restored, so displayed entries reflect the current notebook snapshot.

#### Scenario: Edited backlink updates panel
- **WHEN** the user adds or removes a link to the open page in another note and returns to the open page's Read view
- **THEN** `What Links Here` reflects the current saved link

#### Scenario: Renamed page updates facts and entries
- **WHEN** the open page or a linked page is renamed or moved
- **THEN** page facts, backlinks, see-also entries, and related-page entries show the updated display titles and navigation targets

#### Scenario: Capability toggle refreshes panel
- **WHEN** the user toggles the capability on while a page is open
- **THEN** the panel appears with sections computed from the current notebook snapshot

### Requirement: Malformed notes do not break the panel
Malformed, unreadable, or invalid YAML notes MUST be skipped when computing backlinks, outgoing links, and related pages while remaining available to the rest of the application's normal error handling, and MUST NOT prevent the panel from rendering for the open page.

#### Scenario: Malformed note is skipped
- **WHEN** another notebook note has malformed front matter while a valid page's panel is computed
- **THEN** the malformed note is omitted from derived lists and the panel still renders for the open page

#### Scenario: Unreadable note files are skipped
- **WHEN** a notebook note file cannot be read during page information computation
- **THEN** the panel skips that note without crashing or showing an error placeholder for the open page

### Requirement: Accessible collapsible page information panel
The `Page Information` section MUST appear within the readable-width Read view below the page body, be collapsible through a control exposing its expanded state and accessible name, provide concise accessible empty states for empty link sections, and make every entry keyboard- and pointer-activatable with text cues rather than color alone.

#### Scenario: Section collapses and expands
- **WHEN** the user activates the `Page Information` toggle
- **THEN** the panel collapses or expands and the control announces its expanded state

#### Scenario: Entries are accessible controls
- **WHEN** the panel is inspected with accessibility tools
- **THEN** the toggle and each page entry expose descriptive accessible names, entries are reachable in logical focus order, and entries activate with Return or Space

#### Scenario: High contrast and large text remain readable
- **WHEN** high-contrast mode or large text is enabled
- **THEN** panel headings, entries, empty-state text, and focus indicators remain readable and distinguishable
