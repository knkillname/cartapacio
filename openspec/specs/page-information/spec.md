# page-information Specification

## Purpose

Provides an opt-in Read-view page information capability that surfaces backlinks, outgoing internal links, tag-related pages, and page facts without modifying note files.

## Requirements

### Requirement: What Links Here backlinks
The `What Links Here` section in the Properties dialog MUST list distinct other notebook pages containing valid internal Markdown links that resolve to the open page using existing relative link rules, sorted by display title, excluding the open page itself, duplicate source pages, external links, and broken or escaping links.

#### Scenario: Backlink page is listed
- **WHEN** another page contains a valid relative Markdown link to the target page
- **THEN** the Properties dialog shows that other page in the `What Links Here` section with its display title

#### Scenario: Multiple links from one page appear once
- **WHEN** another page links to the target page twice
- **THEN** that source page appears once in `What Links Here`

#### Scenario: External and broken links are ignored
- **WHEN** pages contain external links, broken relative links, or escaping links that resemble links to the target page
- **THEN** those pages do not appear in `What Links Here` because of those links

#### Scenario: Implicit directory links count as backlinks
- **WHEN** another page links to a pending page through its sibling `.md` path
- **THEN** opening Properties for that pending page lists the linking page under `What Links Here`

#### Scenario: Activating a backlink opens that page
- **WHEN** the user activates a page entry in `What Links Here` by click or keyboard
- **THEN** the Properties dialog closes and that page opens in Read view through the normal navigation flow and becomes the selected sidebar page

### Requirement: See Also outgoing internal links
The `See Also` section in the Properties dialog MUST list distinct internal notebook page targets linked from the target page's Markdown body in first-appearance order, excluding external, broken, or escaping links and duplicate targets, and MUST open the target page when an entry is activated.

#### Scenario: Outgoing links preserve first-appearance order
- **WHEN** the target page links to page B and later to page A and later to page B again
- **THEN** `See Also` lists B then A once each

#### Scenario: Broken and external links are omitted
- **WHEN** the target page contains external links and unresolved relative links
- **THEN** those destinations do not appear in `See Also`

#### Scenario: Activating an outgoing link entry opens the page
- **WHEN** the user activates an entry in `See Also` by click or keyboard
- **THEN** the Properties dialog closes and the target page opens in Read view through the normal navigation flow

### Requirement: Related Pages by shared tags
The `Related Pages` section in the Properties dialog MUST list distinct other notebook pages sharing at least one string tag with the target page, ordered by number of shared tags descending and then display title, and MUST omit pages with no shared tags or pages whose tags are not a sequence of strings.

#### Scenario: Related Pages are ordered by shared tags
- **WHEN** one other page shares two tags with the target page and another shares one tag
- **THEN** `Related Pages` lists the two-tag page before the one-tag page with ties ordered by display title

#### Scenario: No shared tags yields an empty state
- **WHEN** the target page has no tags or no other page shares a tag with it
- **THEN** `Related Pages` shows a concise empty message and no entries

#### Scenario: Unexpected tags shape is ignored safely
- **WHEN** another page has a scalar or mapping `tags` value instead of a list of strings
- **THEN** that page is not matched as a related page and its metadata is not modified

#### Scenario: Activating a related page opens it
- **WHEN** the user activates a page entry in `Related Pages` by click or keyboard
- **THEN** the Properties dialog closes and that page opens in Read view through the normal navigation flow

### Requirement: Derived information stays in memory
Page Information MUST be derived from the current notebook files in memory when the Properties dialog opens and refreshes, and MUST NOT add front matter fields, manifests, indexes, or other files to the notebook or modify any note while computing, displaying, or activating entries.

#### Scenario: Notebook files stay unchanged
- **WHEN** the user opens Properties with the capability enabled and activates backlink, see-also, or related-page entries
- **THEN** no note file or notebook folder gains new files or metadata changes from the Page Information sections

#### Scenario: No persistent index is created
- **WHEN** the Properties dialog computes backlinks and related pages across the notebook
- **THEN** the information exists only in memory for the current notebook snapshot

### Requirement: Malformed notes do not break the panel
Malformed, non-marker, unreadable, or invalid YAML `.md` files are not pages and MUST be skipped when computing backlinks, outgoing links, and related pages in the Properties dialog while remaining untouched on disk, and MUST NOT prevent the dialog or its base properties from rendering for the target page.

#### Scenario: Malformed note is skipped
- **WHEN** another notebook `.md` file has malformed front matter or lacks the Cartapacio marker while a valid page's Properties dialog is opened
- **THEN** that file is omitted from derived lists and the dialog still renders for the target page

#### Scenario: Unreadable note files are skipped
- **WHEN** a notebook page file cannot be read during Page Information computation
- **THEN** the dialog skips that page without crashing or showing an error placeholder for the target page

### Requirement: Toggleable page information in Properties dialog
The `page-information` capability MUST be registered enabled by default, appear in Notebook Settings as an override row labeled `Page Information` with a description of the page properties information sections, and show the collapsible Page Information sections inside the Properties dialog only while enabled. The Read view MUST NOT render a Page Information panel, toggle, or page-extra boxes in or around the Markdown body.

#### Scenario: Enabled sections appear in Properties dialog
- **WHEN** the capability is enabled and the user opens Properties for a page
- **THEN** the Properties dialog shows a collapsible `Page Information` group with the available page information subsections alongside the base tags and timestamp properties

#### Scenario: Capability is enabled by default
- **WHEN** no notebook override exists and global defaults apply
- **THEN** the `page-information` capability resolves active and its Notebook Settings row inherits it enabled

#### Scenario: Disabled sections are absent
- **WHEN** the capability is disabled and the user opens Properties for a page
- **THEN** the Properties dialog shows only its base page properties and no Page Information sections, while Read view never shows page information content

#### Scenario: Read view stays free of page information
- **WHEN** the capability is enabled and a page is open in Read view
- **THEN** the Markdown view shows no Page Information panel, section, toggle, or extra box before or after the body

#### Scenario: Edit view stays free of page information
- **WHEN** the user enters Edit view
- **THEN** raw Markdown remains editable with no page information panel or extra widgets

#### Scenario: Toggling capability updates Properties dialog
- **WHEN** the user enables or disables the capability while a page is open
- **THEN** the next opened Properties dialog reflects the new capability state without restarting the application or modifying the note

### Requirement: Page Information refreshes in Properties dialog
The Properties dialog MUST recompute Page Information from the current notebook snapshot every time it opens and MUST refresh its sections after tag changes made within the dialog, so displayed entries reflect the current notebook state after notes are created, renamed, moved, deleted, restored, or edited.

#### Scenario: Edited backlink updates sections
- **WHEN** the user adds or removes a link to a page in another note and then opens Properties for that page
- **THEN** `What Links Here` reflects the current saved link

#### Scenario: Renamed page updates facts and entries
- **WHEN** a target or linked page is renamed or moved
- **THEN** page facts, backlinks, see-also entries, and related-page entries show the updated display titles and navigation targets when Properties opens again

#### Scenario: Tag edits refresh related sections
- **WHEN** the user adds or removes a tag in the open Properties dialog
- **THEN** the dialog updates tags, related pages, and page facts from the saved note without closing the dialog

#### Scenario: Capability toggle refreshes dialog
- **WHEN** the user toggles the capability and opens Properties for a page
- **THEN** the dialog includes or omits Page Information sections computed from the current notebook snapshot

### Requirement: Accessible collapsible page information sections
The Page Information sections MUST appear inside the Properties dialog with their capability-gated titles and collapsible controls exposing expanded state and accessible names, provide concise accessible empty states for empty link sections, and make every entry keyboard- and pointer-activatable with text cues rather than color alone.

#### Scenario: Sections collapse and expand
- **WHEN** the user activates a Page Information section toggle in the Properties dialog
- **THEN** that section collapses or expands and the control announces its expanded state

#### Scenario: Entries are accessible controls
- **WHEN** the Page Information sections are inspected with accessibility tools
- **THEN** each section toggle and each page entry expose descriptive accessible names, entries are reachable in logical focus order, and entries activate with Return or Space

#### Scenario: High contrast and large text remain readable
- **WHEN** high-contrast mode or large text is enabled
- **THEN** section headings, entries, empty-state text, and focus indicators remain readable and distinguishable

### Requirement: Page facts for current pages
The `Page Facts` section in the Properties dialog MUST display read-only page facts for the target page: display title, notebook-relative path, string tags, managed created and updated timestamps when present, Markdown heading count, and body word count.

#### Scenario: Page Facts show available information
- **WHEN** a page with title, path, tags, timestamps, headings, and body text has Properties open
- **THEN** the `Page Facts` section shows each of those values with readable labels

#### Scenario: Missing optional metadata is handled
- **WHEN** a page has no tags or no managed timestamps in front matter
- **THEN** the `Page Facts` section omits or indicates the missing values without failing

#### Scenario: Pending page facts
- **WHEN** a pending page with no content file has Properties open
- **THEN** `Page Facts` shows its display title and notebook-relative path with empty or omitted optional values without creating a file

### Requirement: Indexed page information graph
The application MUST maintain a disposable per-workspace link graph and tag index so Properties backlinks, outgoing links, and related pages are computed from indexed adjacency without rereading every note body. The graph MUST be invalidated or updated on saves, renames, moves, deletes, and external changes without modifying notebook files.

#### Scenario: Properties uses indexed adjacency
- **WHEN** the user opens Properties for a page in a large notebook with an existing link/tag index
- **THEN** `What Links Here`, `See Also`, and `Related Pages` match current disk links/tags without rereading unrelated note bodies

#### Scenario: Mutation updates graph edges
- **WHEN** a page is saved, renamed, moved, deleted, or externally changed
- **THEN** affected outgoing/backlink edges and tag memberships are updated or invalidated before the next Properties query, with exact same results as a fresh scan

#### Scenario: Malformed and unsafe targets stay excluded
- **WHEN** notes contain malformed front matter, ignored-folder links, external links, escaping paths, or symlink targets
- **THEN** the indexed graph excludes or reports them exactly as the full scan rules require and never writes inside the notebook

#### Scenario: Large-note unrelated bodies are skipped
- **WHEN** a notebook contains multi-megabyte notes with no inline link syntax or no path reference
- **THEN** graph construction/update does not parse those bodies as Markdown and keeps Properties responsive
