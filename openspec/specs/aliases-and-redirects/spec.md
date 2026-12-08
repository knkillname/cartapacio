# aliases-and-redirects Specification

## Purpose

Let readers reach a page by its alternate names and let a redirect page open its
canonical target, while collisions and broken redirects stay visible and
deterministic.

## Requirements

### Requirement: Alias resolution

A page alias SHALL resolve a standard Markdown destination when no real page,
asset, or directory matches it first. Alias matching SHALL ignore case, a
trailing `.md`, a leading `./`, trailing slashes, and repeated whitespace. A
destination SHALL match either a full alias path or the alias leaf name.

#### Scenario: Linking to an alias

- **WHEN** page `Target` declares the alias `Start` and another page links to
  `Start.md`
- **THEN** the destination resolves to the page `Target`

#### Scenario: Ignoring case

- **WHEN** the link uses `start` and the alias is `Start`
- **THEN** the destination resolves to the aliased page

#### Scenario: Preferring a real page

- **WHEN** a real page and an alias have the same normalized name
- **THEN** the real page is the target

### Requirement: Deterministic alias collisions

When several pages claim the same alias, the alphabetically first page slug SHALL
win and every claim SHALL be reported as a collision. Alias collisions SHALL be
visible in Page Information for each involved page and in the debug output.

#### Scenario: Reporting a duplicate alias

- **WHEN** pages `Alpha` and `Beta` both declare the alias `Start`
- **THEN** `Alpha` wins, and a collision names both pages

#### Scenario: Keeping resolution stable

- **WHEN** the same vault is scanned repeatedly
- **THEN** alias resolution and collision output keep the same order

### Requirement: Redirect following

A page whose front matter has a `redirect` SHALL open its canonical target. The
target SHALL be resolved with the same rules as a Markdown link, so it may be a
real page or an alias. A successful redirect SHALL add only the target to page
history.

#### Scenario: Opening a redirect

- **WHEN** page `Old` redirects to `New` and `Old` opens
- **THEN** the application shows `New`

#### Scenario: Following a redirect chain

- **WHEN** `Old` redirects to `Middle` and `Middle` redirects to `New`
- **THEN** opening `Old` shows `New`

#### Scenario: Adding one history entry

- **WHEN** a redirect page opens from another page
- **THEN** Back returns to the previous page, not to the redirect page

### Requirement: Redirect problems

A redirect chain SHALL stop with a visible error when its target is missing,
external, not a page, or part of a cycle. A cycle SHALL be reported without
following it more than once.

#### Scenario: Reporting a cycle

- **WHEN** `A` redirects to `B` and `B` redirects to `A`
- **THEN** opening either page shows a redirect-loop error and the view does not
  change

#### Scenario: Reporting a missing target

- **WHEN** a redirect names a missing page
- **THEN** opening the redirect shows a missing-target error

### Requirement: Redirect and alias diagnostics

Page Information SHALL show aliases, the redirect value, alias collisions that
involve the page, and any redirect problem for the page. What Links Here SHALL
show the current page's aliases.

#### Scenario: Showing an alias collision

- **WHEN** the current page shares an alias with another page
- **THEN** Page Information lists the collision

### Requirement: Alias debug output

The developer command line SHALL expose an `aliases` subcommand that prints
alias targets, collisions, redirects, and redirect problems in a stable order.

#### Scenario: Printing aliases

- **WHEN** `cartapacio.debug aliases` runs on a vault
- **THEN** the same sections and order appear on every run

### Requirement: Source preservation

Alias and redirect handling SHALL NOT rewrite page source. Opening a redirect or
a link to an alias SHALL leave every front-matter byte unchanged.

#### Scenario: Opening a redirect

- **WHEN** a redirect page opens
- **THEN** its file contents are byte-identical afterwards
