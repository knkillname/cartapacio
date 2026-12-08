# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Sandboxed WebKit preview widget for rendered pages."""

from __future__ import annotations

import typing
from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from cartapacio.bindings import Gtk, WebKit
from cartapacio.categorychips import CategoryChips
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.preview.inline import WidgetInlineRenderer
from cartapacio.preview.renderer import PreviewDocument, PreviewRenderer
from cartapacio.preview.widgets import WidgetContent, WidgetWindow

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence
    from urllib.parse import SplitResult

    from cartapacio.plugins.host import PluginHost


class PreviewLink(StrEnum):
    """How the preview classified an activated link."""

    INTERNAL = "internal"
    EXTERNAL = "external"
    WIDGET = "widget"
    ANCHOR = "anchor"
    IGNORED = "ignored"


@dataclass(frozen=True, slots=True)
class PreviewOptions:
    """Appearance and page options for one preview render."""

    dark: bool = False
    high_contrast: bool = False
    page_path: str = ""
    toc: bool = False


class PreviewView(Gtk.Box):
    """Render one page body in a JavaScript-free WebKit view."""

    def __init__(
        self,
        on_internal: Callable[[str], None],
        on_external: Callable[[str], None],
        host: PluginHost | None = None,
        on_category: Callable[[str], None] | None = None,
    ) -> None:
        """Create the WebView and connect link policy handling."""
        super().__init__(orientation=Gtk.Orientation.VERTICAL)
        self._on_internal = on_internal
        self._on_external = on_external
        self._host = host if host is not None else BuiltInPlugins.host()
        self._renderer = PreviewRenderer(self._host)
        self._html = ""
        self._webview = WebKit.WebView()
        self._webview.set_focusable(True)
        self._webview.set_hexpand(True)
        self._webview.set_vexpand(True)
        self.set_hexpand(True)
        self.set_vexpand(True)
        settings = self._webview.get_settings()
        settings.set_enable_javascript(False)
        settings.set_enable_javascript_markup(False)
        settings.set_enable_html5_database(False)
        settings.set_enable_html5_local_storage(False)
        settings.set_enable_webgl(False)
        settings.set_enable_webrtc(False)
        self._webview.connect("decide-policy", self._on_decide_policy)
        self.append(self._webview)
        self._widgets: dict[str, WidgetContent] = {}
        self._appearance = (False, False)
        self._last_widget_dialog: WidgetWindow | None = None
        self._inline = WidgetInlineRenderer()
        self._inline_busy = False
        self._pending_page: tuple[str, str, PreviewOptions | None] | None = None
        self._category_footer = self._build_category_footer(on_category)

    @property
    def webview(self) -> WebKit.WebView:
        """Return the underlying WebKit view."""
        return self._webview

    @property
    def current_html(self) -> str:
        """Return the last rendered HTML document."""
        return self._html

    @property
    def plugin_host(self) -> PluginHost:
        """Return the plugin host used by this preview."""
        return self._host

    def set_plugin_host(self, host: PluginHost) -> None:
        """Replace the plugin host and rebuild the renderer."""
        self._host = host
        self._renderer = PreviewRenderer(host)

    @property
    def last_widget_dialog(self) -> WidgetWindow | None:
        """Return the last diagram window opened from the page."""
        return self._last_widget_dialog

    @property
    def category_footer(self) -> Gtk.Box:
        """Return the compact category footer below the page."""
        return self._category_footer

    @property
    def category_chips(self) -> CategoryChips:
        """Return the category chip row in the footer."""
        return self._category_chips

    def show_categories(self, names: Sequence[str]) -> None:
        """Show category chips below the page, or hide the footer."""
        self._category_chips.show_categories(names)
        self._category_footer.set_visible(bool(names))

    def render(
        self,
        body: str,
        *,
        dark: bool = False,
        high_contrast: bool = False,
        page_path: str = "",
        toc: bool = False,
    ) -> str:
        """Return the rendered preview document for a body."""
        document = self._renderer.render_document(
            body,
            dark=dark,
            high_contrast=high_contrast,
            page_path=page_path,
            toc=toc,
        )
        return self._inline_document(
            document,
            dark=dark,
            high_contrast=high_contrast,
        )

    def show_page(
        self,
        body: str,
        base_uri: str,
        options: PreviewOptions | None = None,
    ) -> None:
        """Render and display one page body."""
        if self._inline_busy:
            self._pending_page = (body, base_uri, options)
            return
        self._inline_busy = True
        try:
            self._show_page(body, base_uri, options)
        finally:
            self._inline_busy = False
        if self._pending_page is not None:
            pending = self._pending_page
            self._pending_page = None
            self.show_page(*pending)

    def _show_page(
        self,
        body: str,
        base_uri: str,
        options: PreviewOptions | None,
    ) -> None:
        selected = options if options is not None else PreviewOptions()
        document = self._renderer.render_document(
            body,
            dark=selected.dark,
            high_contrast=selected.high_contrast,
            page_path=selected.page_path,
            toc=selected.toc,
        )
        self._html = self._inline_document(
            document,
            dark=selected.dark,
            high_contrast=selected.high_contrast,
        )
        self._widgets = {widget.widget_id: widget for widget in document.widgets}
        self._appearance = (selected.dark, selected.high_contrast)
        self.show_categories(())
        self._webview.load_html(self._html, base_uri)

    def _inline_document(
        self,
        document: PreviewDocument,
        *,
        dark: bool,
        high_contrast: bool,
    ) -> str:
        html = document.html
        for widget in document.widgets:
            figure = self._inline.render(
                widget,
                dark=dark,
                high_contrast=high_contrast,
            )
            if figure is not None:
                html = WidgetInlineRenderer.replace_card(html, widget, figure)
        return html

    def open_widget(self, widget_id: str) -> WidgetWindow | None:
        """Open one rendered widget in the larger app-owned window."""
        content = self._widgets.get(widget_id)
        if content is None:
            return None
        dark, high_contrast = self._appearance
        window = WidgetWindow(
            content,
            dark=dark,
            high_contrast=high_contrast,
        )
        self._last_widget_dialog = window
        root = self.get_root()
        if isinstance(root, Gtk.Window):
            window.set_transient_for(root)
        window.present()
        return window

    def handle_uri(self, uri: str) -> PreviewLink:
        """Classify and dispatch an activated URI."""
        parts = urlsplit(uri)
        if self._is_same_document_fragment(parts):
            self._webview.load_uri(uri)
            return PreviewLink.ANCHOR
        if parts.scheme == "cartapacio-widget":
            self.open_widget(parts.path)
            return PreviewLink.WIDGET
        if parts.scheme in {"http", "https", "mailto"}:
            self._on_external(uri)
            return PreviewLink.EXTERNAL
        if parts.scheme == "file":
            self._on_internal(uri)
            return PreviewLink.INTERNAL
        return PreviewLink.IGNORED

    def _is_same_document_fragment(self, target: SplitResult) -> bool:
        """Return whether a URI only changes the fragment of this page."""
        if not target.fragment:
            return False
        current = urlsplit(self._webview.get_uri() or "")
        return (
            target.scheme == current.scheme
            and target.netloc == current.netloc
            and target.path == current.path
            and target.query == current.query
        )

    def _build_category_footer(
        self,
        on_category: Callable[[str], None] | None,
    ) -> Gtk.Box:
        """Build the hidden compact footer with category chips."""
        footer = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        footer.add_css_class("category-footer")
        footer.set_margin_top(6)
        footer.set_margin_bottom(6)
        footer.set_margin_start(12)
        footer.set_margin_end(12)
        label = Gtk.Label(label="Categories")
        label.add_css_class("dim-label")
        label.add_css_class("caption")
        self._category_chips = CategoryChips(on_category or self._ignore_category)
        footer.append(label)
        footer.append(self._category_chips)
        footer.set_visible(False)
        self.append(footer)
        return footer

    def _ignore_category(self, _name: str) -> None:
        """Ignore a chip activation when no callback was supplied."""

    def _on_decide_policy(
        self,
        _webview: WebKit.WebView,
        decision: WebKit.PolicyDecision,
        decision_type: WebKit.PolicyDecisionType,
    ) -> bool:
        """Block navigation and route only link clicks."""
        if decision_type is not WebKit.PolicyDecisionType.NAVIGATION_ACTION:
            return False
        navigation_decision = typing.cast(
            "WebKit.NavigationPolicyDecision",
            decision,
        )
        navigation = navigation_decision.get_navigation_action()
        if navigation is None:
            return False
        if navigation.get_navigation_type() is not WebKit.NavigationType.LINK_CLICKED:
            return False
        uri = navigation.get_request().get_uri()
        decision.ignore()
        if uri:
            self.handle_uri(uri)
        return True
