# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""App-owned sandboxed hosts for trusted, script-backed widgets."""

from __future__ import annotations

import html
import typing
from dataclasses import dataclass
from typing import TYPE_CHECKING

from cartapacio.bindings import Adw, Gtk, WebKit

if TYPE_CHECKING:
    from collections.abc import Iterable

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

_MIN_HEIGHT = 120
_MAX_HEIGHT = 640
_DEFAULT_HEIGHT = 320
_LARGE_WIDTH = 900
_LARGE_HEIGHT = 600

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


@dataclass(frozen=True, slots=True)
class WidgetContent:
    """A trusted widget document supplied by a built-in plugin."""

    widget_id: str
    """Stable identifier used for diagnostics and tests."""

    title: str
    """Human-readable title and accessible name."""

    html: str
    """Trusted app-owned HTML, including any inline widget script."""

    height: int = _DEFAULT_HEIGHT
    """Fixed inline pane height in pixels."""

    @property
    def pane_height(self) -> int:
        """Return the clamped fixed height."""
        return max(_MIN_HEIGHT, min(_MAX_HEIGHT, self.height))


class WidgetDocument:
    """Build the isolated HTML document loaded into a widget view."""

    @staticmethod
    def render(
        content: WidgetContent,
        *,
        dark: bool = False,
        high_contrast: bool = False,
    ) -> str:
        """Return a complete widget document with its own CSP and theme."""
        classes = ["rich-widget"]
        if dark:
            classes.append("dark")
        if high_contrast:
            classes.append("high-contrast")
        title = html.escape(content.title)
        class_attribute = " ".join(classes)
        return (
            "<!DOCTYPE html>\n"
            '<html lang="en">\n'
            "<head>\n"
            '<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<meta http-equiv="Content-Security-Policy" content="{WIDGET_CONTENT_SECURITY_POLICY}">\n'
            f"<title>{title}</title>\n"
            "<style>\n"
            f"{_WIDGET_STYLE}"
            "</style>\n"
            "</head>\n"
            f'<body class="{class_attribute}">\n'
            f"<main>\n{content.html}</main>\n"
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
        show_open_button: bool = True,
    ) -> None:
        """Build the title row, widget view, and fallback."""
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        self._content = content
        self._dark = dark
        self._high_contrast = high_contrast
        self._last_dialog: WidgetDialog | None = None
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
        header = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        title = Gtk.Label(label=content.title, xalign=0)
        title.add_css_class("heading")
        title.set_hexpand(True)
        header.append(title)
        self._open_button: Gtk.Button | None = None
        if show_open_button:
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

    @property
    def content(self) -> WidgetContent:
        """Return the widget content."""
        return self._content

    @property
    def showing_fallback(self) -> bool:
        """Return whether the pane shows the failure fallback."""
        return self._stack.get_visible_child_name() == "fallback"

    @property
    def last_dialog(self) -> WidgetDialog | None:
        """Return the last opened larger dialog."""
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

    def open_larger(self) -> WidgetDialog:
        """Open the same widget in a larger dialog."""
        dialog = WidgetDialog(
            self._content,
            dark=self._dark,
            high_contrast=self._high_contrast,
        )
        self._last_dialog = dialog
        root = self.get_root()
        dialog.present(typing.cast("Gtk.Widget | None", root))
        return dialog

    def _load(self) -> None:
        document = WidgetDocument.render(
            self._content,
            dark=self._dark,
            high_contrast=self._high_contrast,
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


class WidgetDialog(Adw.Dialog):
    """Show one widget in a larger app-owned dialog."""

    def __init__(
        self,
        content: WidgetContent,
        *,
        dark: bool = False,
        high_contrast: bool = False,
    ) -> None:
        """Build the larger view."""
        super().__init__(title=content.title)
        self.set_content_width(_LARGE_WIDTH)
        self.set_content_height(_LARGE_HEIGHT)
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        close = Gtk.Button(label="Close")
        close.connect("clicked", self._on_close)
        header.pack_end(close)
        toolbar.add_top_bar(header)
        pane = WidgetPane(
            content,
            dark=dark,
            high_contrast=high_contrast,
            show_open_button=False,
        )
        pane.set_size_request(_LARGE_WIDTH, _LARGE_HEIGHT)
        toolbar.set_content(pane)
        self.set_child(toolbar)
        self._pane = pane

    def _on_close(self, _button: Gtk.Button) -> None:
        self.close()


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
