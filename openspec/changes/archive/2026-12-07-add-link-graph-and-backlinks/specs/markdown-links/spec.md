# Spec Delta

## MODIFIED Requirements

### Requirement: Link occurrence data

The scanner SHALL return one occurrence for every managed link destination,
carrying the destination text, its exact start and end offsets, the raw source
form, the style, the kind, the fragment, the title, any reference labels, and
the rendered link text when the source provides one. The span SHALL cover only
the destination text, excluding angle brackets, titles, and surrounding
Markdown. An occurrence without visible text MAY leave the text empty.

#### Scenario: Reporting an inline link

- **WHEN** `[Target](Target.md)` is scanned
- **THEN** one inline link occurrence reports destination `Target.md`, text
  `Target`, and a span covering exactly the destination bytes

#### Scenario: Reporting a fragment and title

- **WHEN** `[Titled](Target.md#part "Target title")` is scanned
- **THEN** the occurrence reports fragment `part`, title `Target title`, and a
  destination span covering `Target.md#part`

#### Scenario: Reporting an image

- **WHEN** `![Picture](assets/pic.png)` is scanned
- **THEN** one image occurrence reports destination `assets/pic.png`

#### Scenario: Excluding angle brackets

- **WHEN** `[Target](<Target.md>)` is scanned
- **THEN** the destination span covers `Target.md` without `<` or `>`
