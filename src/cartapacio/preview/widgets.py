# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""App-owned sandboxed hosts for trusted, script-backed widgets."""

from __future__ import annotations

import html
import typing
from typing import TYPE_CHECKING

from cartapacio.bindings import Adw, Gtk, WebKit
from cartapacio.plugins.api import WidgetDefinition as WidgetContent  # noqa: TC001

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

WIDGET_CONTENT_SECURITY_POLICY = (
    "default-src 'none'; "
    "script-src 'unsafe-inline'; "
    "style-src 'unsafe-inline'; "
    "img-src data:; "
    "font-src data:; "
    "connect-src 'none'; "
    "media-src 'none'; "
    "frame-src 'none'; "
    "object-src 'none'; "
    "base-uri 'none'; "
    "form-action 'none'"
)
"""Policy for the isolated widget document."""

_LARGE_WIDTH = 1000
_LARGE_HEIGHT = 700

_WIDGET_STYLE = """
:root {
  color-scheme: light dark;
  --bg: #ffffff;
  --fg: #1d1d1d;
  --muted: #5e5e5e;
  --border: #d4d4d4;
  --accent: #1c5fb8;
}
body.dark {
  --bg: #1e1e1e;
  --fg: #f2f2f2;
  --muted: #b8b8b8;
  --border: #454545;
  --accent: #8ab4f8;
}
body.high-contrast {
  --bg: #000000;
  --fg: #ffffff;
  --muted: #ffffff;
  --border: #ffffff;
  --accent: #ffff00;
}
html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--fg);
  font-family: system-ui, -apple-system, "Cantarell", "Noto Sans", sans-serif;
  font-size: 15px;
  line-height: 1.5;
}
main { padding: 12px; }
"""

_INTERACTIVE_STYLE = """
html, body { height: 100%; }
body.interactive main {
  height: 100%;
  box-sizing: border-box;
  padding: 8px;
}
.diagram-viewport {
  width: 100%;
  height: 100%;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
}
.diagram-viewport.dragging { cursor: grabbing; }
.diagram-canvas { transform-origin: 0 0; will-change: transform; }
.diagram-canvas svg { display: block; max-width: none !important; }
"""

_INTERACTIVE_SCRIPT = """
(function () {
  var viewport = document.getElementById("diagram-viewport");
  var canvas = document.getElementById("diagram-canvas");
  if (!viewport || !canvas) { return; }
  var scale = 1;
  var offsetX = 0;
  var offsetY = 0;
  var size = null;
  var minScale = 0.15;
  var maxScale = 12;
  function apply() {
    var svg = canvas.querySelector("svg");
    if (svg && size) {
      svg.setAttribute("width", size.width * scale);
      svg.setAttribute("height", size.height * scale);
    }
    canvas.style.transform =
      "translate(" + offsetX + "px, " + offsetY + "px)";
  }
  function dimensions(svg) {
    var viewBox = svg.getAttribute("viewBox");
    if (viewBox) {
      var parts = viewBox.split(/[ ,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        return { width: parts[2], height: parts[3] };
      }
    }
    var box = svg.getBoundingClientRect();
    return { width: box.width || 1, height: box.height || 1 };
  }
  function prepare(svg) {
    size = dimensions(svg);
    svg.setAttribute("width", size.width);
    svg.setAttribute("height", size.height);
    svg.style.maxWidth = "none";
    svg.style.display = "block";
    return size;
  }
  function fit() {
    var svg = canvas.querySelector("svg");
    if (!svg) { return; }
    var current = prepare(svg);
    var width = viewport.clientWidth;
    var height = viewport.clientHeight;
    if (!width || !height) { return; }
    scale = Math.min(width / current.width, height / current.height) * 0.92;
    scale = Math.max(minScale, Math.min(maxScale, scale));
    offsetX = (width - current.width * scale) / 2;
    offsetY = (height - current.height * scale) / 2;
    apply();
  }
  function zoom(factor, centerX, centerY) {
    if (!size) { fit(); }
    var next = Math.max(minScale, Math.min(maxScale, scale * factor));
    if (next === scale) { return; }
    var x = centerX === undefined ? viewport.clientWidth / 2 : centerX;
    var y = centerY === undefined ? viewport.clientHeight / 2 : centerY;
    offsetX = x - (x - offsetX) * (next / scale);
    offsetY = y - (y - offsetY) * (next / scale);
    scale = next;
    apply();
  }
  window.__cartapacioZoom = function (factor) { zoom(factor); };
  window.__cartapacioFit = fit;
  window.__cartapacioReset = function () {
    scale = 1;
    offsetX = 0;
    offsetY = 0;
    fit();
  };
  var dragging = false;
  var previousX = 0;
  var previousY = 0;
  viewport.addEventListener("pointerdown", function (event) {
    if (event.button !== 0) { return; }
    dragging = true;
    previousX = event.clientX;
    previousY = event.clientY;
    viewport.classList.add("dragging");
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointermove", function (event) {
    if (!dragging) { return; }
    offsetX += event.clientX - previousX;
    offsetY += event.clientY - previousY;
    previousX = event.clientX;
    previousY = event.clientY;
    apply();
  });
  function stop(event) {
    dragging = false;
    viewport.classList.remove("dragging");
    if (event && event.pointerId !== undefined && viewport.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  }
  viewport.addEventListener("pointerup", stop);
  viewport.addEventListener("pointercancel", stop);
  viewport.addEventListener("wheel", function (event) {
    event.preventDefault();
    var rect = viewport.getBoundingClientRect();
    zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  window.addEventListener("keydown", function (event) {
    if (event.key === "+" || event.key === "=") {
      zoom(1.2);
      event.preventDefault();
    } else if (event.key === "-") {
      zoom(1 / 1.2);
      event.preventDefault();
    } else if (event.key === "0") {
      fit();
      event.preventDefault();
    }
  });
  var observer = new MutationObserver(function () {
    if (canvas.querySelector("svg")) {
      observer.disconnect();
      fit();
    }
  });
  observer.observe(canvas, { childList: true, subtree: true });
  if (canvas.querySelector("svg")) { fit(); }
})();
"""


class WidgetDocument:
    """Build the isolated HTML document loaded into a widget view."""

    @staticmethod
    def render(
        content: WidgetContent,
        *,
        dark: bool = False,
        high_contrast: bool = False,
        interactive: bool = False,
    ) -> str:
        """Return a complete widget document with its own CSP and theme."""
        classes = ["rich-widget"]
        if dark:
            classes.append("dark")
        if high_contrast:
            classes.append("high-contrast")
        if interactive:
            classes.append("interactive")
        title = html.escape(content.title)
        class_attribute = " ".join(classes)
        marker = f"{content.widget_id}:{int(dark)}:{int(high_contrast)}"
        styles = _WIDGET_STYLE
        if interactive:
            styles = f"{styles}{_INTERACTIVE_STYLE}"
            body = (
                "<main>\n"
                '<div id="diagram-viewport" class="diagram-viewport">'
                '<div id="diagram-canvas" class="diagram-canvas">'
                f"{content.html}"
                "</div></div>"
                "</main>\n"
                f"<script>\n{_INTERACTIVE_SCRIPT}</script>\n"
            )
        else:
            body = f"<main>\n{content.html}</main>\n"
        return (
            "<!DOCTYPE html>\n"
            '<html lang="en">\n'
            "<head>\n"
            '<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<meta http-equiv="Content-Security-Policy" content="{WIDGET_CONTENT_SECURITY_POLICY}">\n'
            f'<meta name="cartapacio-widget-marker" content="{html.escape(marker, quote=True)}">\n'
            f"<title>{title}</title>\n"
            "<style>\n"
            f"{styles}"
            "</style>\n"
            "</head>\n"
            f'<body class="{class_attribute}">\n'
            f"{body}"
            "</body>\n"
            "</html>\n"
        )


class WidgetPane(Gtk.Box):
    """Show one fixed-height widget in an app-owned WebKit view."""

    def __init__(
        self,
        content: WidgetContent,
        *,
        dark: bool = False,
        high_contrast: bool = False,
        show_header: bool = True,
        interactive: bool = False,
    ) -> None:
        """Build the optional header, widget view, and fallback."""
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        self._content = content
        self._dark = dark
        self._high_contrast = high_contrast
        self._interactive = interactive
        self._last_dialog: WidgetWindow | None = None
        self._webview = WebKit.WebView()
        self._webview.set_hexpand(True)
        self._webview.set_vexpand(True)
        self._webview.set_size_request(-1, content.pane_height)
        settings = self._webview.get_settings()
        settings.set_enable_javascript(True)
        settings.set_enable_javascript_markup(True)
        settings.set_enable_html5_database(False)
        settings.set_enable_html5_local_storage(False)
        settings.set_enable_webgl(False)
        settings.set_enable_webrtc(False)
        settings.set_enable_media(False)
        manager = self._webview.get_user_content_manager()
        for script in content.user_scripts:
            manager.add_script(
                WebKit.UserScript.new(
                    script,
                    WebKit.UserContentInjectedFrames.ALL_FRAMES,
                    WebKit.UserScriptInjectionTime.START,
                    None,
                    None,
                ),
            )
        self._webview.connect("decide-policy", self._on_decide_policy)
        self._webview.connect("create", self._on_create)
        self._webview.connect("load-failed", self._on_load_failed)
        self._webview.connect("web-process-terminated", self._on_process_terminated)
        self._webview.update_property(
            [Gtk.AccessibleProperty.LABEL],
            [content.title],
        )
        self._fallback = Adw.StatusPage(
            icon_name="dialog-warning-symbolic",
            title="Widget unavailable",
            description="The widget could not be displayed.",
        )
        self._stack = Gtk.Stack()
        self._stack.add_named(self._webview, "content")
        self._stack.add_named(self._fallback, "fallback")
        self._stack.set_visible_child_name("content")
        self._open_button: Gtk.Button | None = None
        if show_header:
            header = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
            title = Gtk.Label(label=content.title, xalign=0)
            title.add_css_class("heading")
            title.set_hexpand(True)
            header.append(title)
            self._open_button = Gtk.Button(icon_name="view-fullscreen-symbolic")
            self._open_button.set_tooltip_text("Open larger")
            self._open_button.update_property(
                [Gtk.AccessibleProperty.LABEL],
                ["Open larger"],
            )
            self._open_button.connect("clicked", self._on_open_larger)
            header.append(self._open_button)
            self.append(header)
        self.append(self._stack)
        self._load()

    @property
    def webview(self) -> WebKit.WebView:
        """Return the widget WebView."""
        return self._webview

    def run_script(self, script: str) -> None:
        """Run one app-owned script in the widget view."""
        self._webview.evaluate_javascript(script, -1, None, None, None, None, None)

    @property
    def content(self) -> WidgetContent:
        """Return the widget content."""
        return self._content

    @property
    def showing_fallback(self) -> bool:
        """Return whether the pane shows the failure fallback."""
        return self._stack.get_visible_child_name() == "fallback"

    @property
    def last_dialog(self) -> WidgetWindow | None:
        """Return the last opened larger window."""
        return self._last_dialog

    def show_fallback(self, reason: str) -> None:
        """Show a readable fallback in place of the widget."""
        self._fallback.set_description(reason)
        self._stack.set_visible_child_name("fallback")

    def set_appearance(self, *, dark: bool, high_contrast: bool) -> None:
        """Reload the widget with a new theme."""
        self._dark = dark
        self._high_contrast = high_contrast
        self._load()

    def open_larger(self) -> WidgetWindow:
        """Open the same widget in a larger, resizable window."""
        window = WidgetWindow(
            self._content,
            dark=self._dark,
            high_contrast=self._high_contrast,
        )
        self._last_dialog = window
        root = self.get_root()
        if isinstance(root, Gtk.Window):
            window.set_transient_for(root)
        window.present()
        return window

    def _load(self) -> None:
        document = WidgetDocument.render(
            self._content,
            dark=self._dark,
            high_contrast=self._high_contrast,
            interactive=self._interactive,
        )
        self._stack.set_visible_child_name("content")
        self._webview.load_html(document, "about:blank")

    def _on_open_larger(self, _button: Gtk.Button) -> None:
        self.open_larger()

    def _on_decide_policy(
        self,
        _webview: WebKit.WebView,
        decision: WebKit.PolicyDecision,
        decision_type: WebKit.PolicyDecisionType,
    ) -> bool:
        if decision_type is not WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            return False
        navigation_decision = typing.cast(
            "WebKit.NavigationPolicyDecision",
            decision,
        )
        navigation = navigation_decision.get_navigation_action()
        if navigation is None:
            return False
        navigation_type = navigation.get_navigation_type()
        if navigation_type in {
            WebKit.NavigationType.LINK_CLICKED,
            WebKit.NavigationType.FORM_SUBMITTED,
        }:
            decision.ignore()
            return True
        uri = navigation.get_request().get_uri()
        if uri and not uri.startswith("about:"):
            decision.ignore()
            return True
        return False

    def _on_create(
        self,
        _webview: WebKit.WebView,
        _navigation_action: WebKit.NavigationAction,
    ) -> WebKit.WebView | None:
        return None

    def _on_load_failed(
        self,
        _webview: WebKit.WebView,
        _load_event: WebKit.LoadEvent,
        _failing_uri: str,
        error: object,
    ) -> bool:
        self.show_fallback(f"The widget could not be loaded: {error}")
        return True

    def _on_process_terminated(
        self,
        _webview: WebKit.WebView,
        _reason: WebKit.WebProcessTerminationReason,
    ) -> None:
        self.show_fallback("The widget stopped unexpectedly.")


class WidgetWindow(Adw.Window):
    """Show one widget in a resizable, zoomable app-owned window."""

    def __init__(
        self,
        content: WidgetContent,
        *,
        dark: bool = False,
        high_contrast: bool = False,
    ) -> None:
        """Build the resizable viewer with zoom and fit controls."""
        super().__init__(title=content.title)
        self.set_default_size(_LARGE_WIDTH, _LARGE_HEIGHT)
        self.set_resizable(True)
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        header.pack_start(
            self._action_button(
                "zoom-out-symbolic",
                "Zoom out",
                lambda _button: self._zoom(1 / 1.25),
            ),
        )
        header.pack_start(
            self._action_button(
                "zoom-in-symbolic",
                "Zoom in",
                lambda _button: self._zoom(1.25),
            ),
        )
        header.pack_start(
            self._action_button(
                "zoom-fit-best-symbolic",
                "Fit to window",
                lambda _button: self._fit(),
            ),
        )
        close = Gtk.Button(label="Close")
        close.connect("clicked", lambda _button: self.close())
        header.pack_end(close)
        toolbar.add_top_bar(header)
        self._pane = WidgetPane(
            content,
            dark=dark,
            high_contrast=high_contrast,
            show_header=False,
            interactive=True,
        )
        toolbar.set_content(self._pane)
        self.set_content(toolbar)
        self.connect("map", self._on_map)

    @property
    def pane(self) -> WidgetPane:
        """Return the widget pane in this window."""
        return self._pane

    def _zoom(self, factor: float) -> None:
        self._pane.run_script(
            f"window.__cartapacioZoom && window.__cartapacioZoom({factor})",
        )

    def _fit(self) -> None:
        self._pane.run_script("window.__cartapacioFit && window.__cartapacioFit()")

    @staticmethod
    def _action_button(
        icon_name: str,
        label: str,
        callback: Callable[[Gtk.Button], None],
    ) -> Gtk.Button:
        button = Gtk.Button(icon_name=icon_name)
        button.set_tooltip_text(label)
        button.update_property([Gtk.AccessibleProperty.LABEL], [label])
        button.connect("clicked", callback)
        return button

    def _on_map(self, _window: Gtk.Window) -> None:
        self._pane.webview.grab_focus()


class WidgetHost(Gtk.Box):
    """Stack fixed-height widget panes below the page view."""

    def __init__(self) -> None:
        """Create an empty host."""
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        self.set_visible(False)

    @property
    def panes(self) -> tuple[WidgetPane, ...]:
        """Return the visible widget panes."""
        panes: list[WidgetPane] = []
        child = self.get_first_child()
        while child is not None:
            if isinstance(child, WidgetPane):
                panes.append(child)
            child = child.get_next_sibling()
        return tuple(panes)

    def show_widgets(
        self,
        widgets: Iterable[WidgetContent],
        *,
        dark: bool = False,
        high_contrast: bool = False,
    ) -> None:
        """Replace the current widgets with a new set."""
        self.clear()
        for content in widgets:
            self.append(
                WidgetPane(
                    content,
                    dark=dark,
                    high_contrast=high_contrast,
                ),
            )
        self.set_visible(bool(widgets))

    def clear(self) -> None:
        """Remove every widget pane."""
        child = self.get_first_child()
        while child is not None:
            following = child.get_next_sibling()
            self.remove(child)
            child = following
        self.set_visible(False)
