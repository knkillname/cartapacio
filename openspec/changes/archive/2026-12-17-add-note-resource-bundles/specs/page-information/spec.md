# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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

### Requirement: Malformed notes do not break the panel
Malformed, non-marker, unreadable, or invalid YAML `.md` files are not pages and MUST be skipped when computing backlinks, outgoing links, and related pages in the Properties dialog while remaining untouched on disk, and MUST NOT prevent the dialog or its base properties from rendering for the target page.

#### Scenario: Malformed note is skipped
- **WHEN** another notebook `.md` file has malformed front matter or lacks the Cartapacio marker while a valid page's Properties dialog is opened
- **THEN** that file is omitted from derived lists and the dialog still renders for the target page

#### Scenario: Unreadable note files are skipped
- **WHEN** a notebook page file cannot be read during Page Information computation
- **THEN** the dialog skips that page without crashing or showing an error placeholder for the target page

## REMOVED Requirements

### Requirement: Read-only page facts
**Reason**: Plain Markdown pages are no longer Cartapacio notes; page facts are restated for marker-valid and pending pages in `Page facts for current pages`.
**Migration**: None; files without the marker are assets or ignored.
