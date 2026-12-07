# Design

## Context

See `proposal.md`. The window already has a page state and a navigation history
from Change 19. The renderer must stay GTK-free; the WebKit widget owns the
sandbox and link policy.

## Goals / Non-Goals

- **Goals:** GFM rendering, sandbox, appearance, internal/external/broken link
  handling, default preview.
- **Non-Goals:** editing, live reload, image lightbox, search highlighting,
  print/export, and remote asset caching.

## Decisions

### 1. Two modules: renderer and view

`cartapacio.preview_renderer` builds a complete HTML document from a page body
with `markdown-it-py` in `gfm-like` mode plus a small task-list core rule. It
imports no GTK. `cartapacio.preview_view` wraps `WebKit.WebView`, disables
scripts, and routes link policy.

### 2. Strict CSP and disabled scripts

The document includes:

```text
default-src 'none';
img-src file: data:;
style-src 'unsafe-inline';
font-src data:;
base-uri 'none';
form-action 'none'
```

The WebView additionally disables JavaScript, JavaScript markup, HTML5 storage,
WebGL, WebRTC, and HTML5 databases. Raw HTML is rendered, but scripts cannot
execute.

### 3. Base URI per page

`load_html` receives the page's directory as the base URI, so relative images
and links resolve from the page location. Root-style links that WebKit resolves
against the filesystem root are mapped back through the vault by `_link_key`.

### 4. Link dispatch in the window

`PreviewView.handle_uri` classifies a URI:

- `http`, `https`, `mailto` → external handler.
- `file` → internal handler.
- anything else → ignored.

The window's internal handler converts the file path to a vault-relative slug,
looks it up in `_nodes_by_key`, and navigates. A miss shows an `Adw.Toast`. The
external handler calls `Gio.AppInfo.launch_default_for_uri`.

### 5. Appearance classes

The renderer takes `dark` and `high_contrast` flags and adds them to the body
class. `CartapacioWindow.preview_appearance` reads `Adw.StyleManager` and the
GTK theme name; `notify::dark` and `notify::gtk-theme-name` re-render the
current page. CSS variables define light, dark, and high-contrast palettes.

### 6. Preview is the page state

The page stack child is the `PreviewView`, so selecting a page renders it
immediately. The edit toggle remains a placeholder for Change 21.

## Risks / Trade-offs

- **WebKit dependency** → Required for faithful rendering; tests skip only if
  WebKit is unavailable, which is not the target platform.
- **CSP may block some legitimate embeds** → Intentional; v1 supports local
  assets only.
- **Root-style resolution is heuristic** → It only accepts paths that map to a
  known sidebar node.
- **Re-render on appearance change** → Replaces the document and resets scroll
  position; acceptable for the reader.

## Migration Plan

No data migration. Additive renderer and view; the placeholder page state is
replaced.
