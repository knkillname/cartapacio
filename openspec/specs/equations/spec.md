# equations Specification

## Purpose

Render a documented subset of LaTeX as accessible MathML without page scripts
or remote assets, using the delimiters readers already know from Google
Colaboratory and similar Markdown tools.

## Requirements

### Requirement: Display equations from fenced blocks

A fenced code block with the `math` info string SHALL render as a display
MathML equation. An unknown fence info string SHALL stay an ordinary code block.

#### Scenario: Rendering a display equation

- **WHEN** a page contains a `math` fenced block with `E = mc^2`
- **THEN** the preview contains a block MathML equation

#### Scenario: Leaving other fences alone

- **WHEN** a page contains a `python` fenced block
- **THEN** it still renders as a code block

### Requirement: Equations from Colaboratory-style delimiters

The preview SHALL render `$...$` and `\(...\)` as inline MathML and `$$...$$`
and `\[...\]` as display MathML. A single-dollar span SHALL NOT include leading
or trailing whitespace. Inline code spans, fenced code blocks, and escaped
dollar signs SHALL keep their literal text.

#### Scenario: Rendering inline math

- **WHEN** a page contains `The mass is $E = mc^2$` or `The mass is \(E = mc^2\)`
- **THEN** the preview contains inline MathML without the delimiters

#### Scenario: Rendering display math

- **WHEN** a page contains `$$x^2$$` or `\[x^2\]`
- **THEN** the preview contains a display MathML equation

#### Scenario: Keeping code and currency literal

- **WHEN** a page contains `$x$` inside a code span, a fenced code block, an
  escaped `\$x\$`, or a price such as `$5 today`
- **THEN** the preview shows the original text instead of an equation

### Requirement: Inline equations from raw HTML wrappers

The existing raw HTML `span.math` and `div.math` wrappers SHALL render as MathML.
The wrapper body MAY include `$...$`, `$$...$$`, `\(...\)`, or `\[...\]`
delimiters, which SHALL be removed before conversion. A `span` SHALL render
inline and a `div` SHALL render as a display equation. An already-rendered
equation inside a wrapper SHALL NOT be converted a second time.

#### Scenario: Rendering inline math

- **WHEN** a page contains `<span class="math">\(E = mc^2\)</span>`
- **THEN** the preview contains inline MathML without the delimiters

#### Scenario: Rendering wrapped display math

- **WHEN** a page contains `<div class="math">\[x^2\]</div>`
- **THEN** the preview contains a display MathML equation

### Requirement: Bounded LaTeX subset

The converter SHALL accept a documented subset of LaTeX that includes numbers,
identifiers, operators, Greek letters, fractions, square roots, superscripts,
subscripts, text, and common functions. It SHALL reject unsupported commands.

#### Scenario: Converting common notation

- **WHEN** the source uses `\frac`, `^`, `_`, `\sqrt`, or a Greek letter
- **THEN** the preview contains the matching MathML structure

#### Scenario: Rejecting an unknown command

- **WHEN** the source uses a command outside the documented subset
- **THEN** the equation is not rendered and the source is shown with an error

### Requirement: Accessible MathML

The rendered equation SHALL include the MathML namespace, a display mode, the
original TeX as an annotation, and fallback text. It SHALL remain usable with a
screen reader.

#### Scenario: Inspecting an equation

- **WHEN** an equation renders
- **THEN** the MathML includes an `alttext` and an `application/x-tex`
  annotation

### Requirement: Safe math conversion

The converter SHALL escape all user text and SHALL reject commands that create
links, include files, load remote assets, add styles, or emit raw HTML. It SHALL
NOT change the preview content security policy, enable JavaScript, or load a
remote font.

#### Scenario: Rejecting a sandbox escape

- **WHEN** the source contains `\href`, `\includegraphics`, `\style`, or raw HTML
- **THEN** no such markup appears in the preview and a readable error is shown

#### Scenario: Keeping the sandbox

- **WHEN** an equation renders
- **THEN** the preview keeps its strict content security policy and remains
  JavaScript-free

### Requirement: Equation errors

A conversion failure SHALL show the original source and a readable error in the
page instead of a blank area or a broken preview.

#### Scenario: Showing a conversion error

- **WHEN** an equation cannot be converted
- **THEN** the page shows the source and an error message at the equation's place
