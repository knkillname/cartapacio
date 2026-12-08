# Design

## Context

See `proposal.md`. The widget runtime already provides an isolated app-owned
WebKit view with a fixed pane, larger dialog, themes, and a fallback. The plugin
kernel can claim fenced info strings but only returns inline HTML. Mermaid needs
a widget, not inline markup.

## Goals / Non-Goals

**Goals:**

- A standard `mermaid` fence becomes a diagram without new syntax.
- The engine runs offline inside the existing widget sandbox.
- The page stays JavaScript-free.
- Invalid diagrams stay readable.
- Themes follow the app.

**Non-Goals:**

- Editing diagrams in the app.
- Remote Mermaid or a CDN fallback.
- HTML labels or interactive links inside diagrams.
- Third-party diagram engines.

## Decisions

### 1. Add a widget-fence contribution

`Plugin` gains a tuple of `WidgetFenceRenderer` contributions. A renderer claims
an info string and returns a GTK-free `WidgetDefinition` with a title, trusted
HTML, fixed height, and app-owned user scripts. The kernel stays GTK-free.

`PreviewRenderer.render_document()` collects widgets in the Markdown environment
and replaces the fence with a small placeholder. `PreviewView.show_page()` sends
the collected widgets to the widget host below the page.

Alternative: return an iframe from the ordinary fence renderer. Rejected because
the page preview has JavaScript disabled and the runtime is a separate view.

### 2. Bundle Mermaid and inject it as a user script

`src/cartapacio/resources/mermaid.min.js` ships in the package with its MIT
license. `WidgetContent.user_scripts` are added to the widget view through
`WebKit.UserContentManager`, so the diagram document stays small and does not
inline a multi-megabyte script for every diagram.

The diagram document contains the escaped source in a `pre.mermaid` element and
a short inline script that initializes Mermaid with:

- `startOnLoad: false`
- `securityLevel: "strict"`
- `htmlLabels: false`
- a theme chosen from the document's appearance class

The inline script catches parse errors, hides the failed render, and writes the
source and message into a `diagram-error` callout.

### 3. Fixed height and larger view

Diagrams use a 360px pane. The runtime already provides the larger-view dialog.
No page script measures or resizes the pane.

### 4. Error handling

Mermaid runs asynchronously in the widget. A parse failure or missing engine is
caught in the widget script and shown as text. The host also keeps its generic
load-failure and process-termination fallbacks.

## Risks / Trade-offs

- [The bundled engine is large] → It ships once in the package and is injected
  as a user script; the preview render stays synchronous only for the
  placeholder.
- [A Mermaid security bug] → Strict security level, HTML labels off, no network
  in the widget CSP, and no page access.
- [Theme changes reload the widget] → Diagrams are stateless; reload with the
  new appearance.
- [A diagram is too large for the pane] → Fixed pane plus the larger view;
  document that complex diagrams need the larger view.
- [The resource is missing from a wheel] → Packaging tests and the runtime
  loader surface a readable error.
