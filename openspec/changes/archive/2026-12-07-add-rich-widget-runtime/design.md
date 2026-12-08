# Design

## Context

See `proposal.md`. The page preview is a single WebKit view with JavaScript
disabled and a strict content security policy. The masterplan needs Mermaid,
which requires scripts. Enabling JavaScript in the page view would weaken the
existing boundary, so the runtime uses a second, app-owned WebKit view instead.

## Goals / Non-Goals

**Goals:**

- Keep the page preview exactly as strict as it is today.
- Run trusted widget scripts in a separate view with no network and no page
  access.
- Provide a fixed pane, a larger view, themes, and a failure fallback.
- Make the contract easy for the next Mermaid change to consume.

**Non-Goals:**

- Third-party widgets or remote widget runtimes.
- Arbitrary plugin JavaScript in the page document.
- Auto-sizing the widget from the page.
- A full browser surface with history, downloads, or developer tools.

## Decisions

### 1. A separate WebView, not an iframe in the page

The page view stays JavaScript-disabled. A `WidgetPane` owns its own
`WebKit.WebView` with JavaScript enabled, loaded from a self-contained widget
document. This is stronger isolation than an iframe and preserves the existing
preview tests and security policy.

Alternative: enable JavaScript globally and use a sandboxed iframe. Rejected
because the page would share a JavaScript engine and could embed its own
iframes; the app-owned view keeps the page document script-free.

### 2. A dedicated widget document with its own CSP

`WidgetDocument` builds a complete HTML document with:

```text
default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';
img-src data:; font-src data:; connect-src 'none'; media-src 'none';
frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

The widget has no remote sources and no session or storage APIs. The host also
disables HTML5 database, local storage, WebGL, WebRTC, and media.

### 3. Fixed pane plus a larger dialog

`WidgetContent` carries a title, trusted HTML, and a fixed height. `WidgetPane`
uses that height, shows a title row, and offers a larger-view button. The larger
dialog loads the same document at a larger fixed size. Neither surface tries to
measure the page or auto-size from content.

### 4. Navigation and failure boundaries

The pane blocks link clicks, forms, and new windows through the WebKit policy
signals and `create` signal. A load failure or render-process termination swaps
the pane to an `Adw.StatusPage` fallback. Widgets that need a second page are out
of scope.

### 5. Theme through document classes

The pane rebuilds or reloads the document when the appearance changes. The
document adds `dark` or `high-contrast` classes and CSS variables, matching the
page preview's appearance names.

## Risks / Trade-offs

- [A widget script escapes its view] → Separate WebView, strict CSP, no network,
  no storage, and blocked navigation.
- [The pane is not truly inline with the page] → It is an app-owned pane at the
  page's fixed size; the next Mermaid change owns the final placement decision.
- [Reloading on theme changes loses widget state] → Widgets are expected to be
  stateless renderers; document this.
- [A broken widget leaves a blank area] → Show the fallback on load failure and
  process termination.
- [Widget scripts are trusted] → Only built-in plugins may supply widgets; local
  plugins stay disabled until the later consent milestone.
