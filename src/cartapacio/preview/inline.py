# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Render widget definitions to inert inline images for the page preview.

The page preview stays JavaScript-free. A widget is rendered once in the
app-owned WebKit sandbox, its SVG is extracted, and the SVG is embedded in the
page as a data image. The live, interactive widget is still available through
the expand action.
"""

from __future__ import annotations

import base64
import html
import json
import re
import time
from typing import TYPE_CHECKING

from gi.repository import GLib

from cartapacio.bindings import Gio, WebKit
from cartapacio.preview.widgets import WidgetDocument

if TYPE_CHECKING:
    from cartapacio.plugins.api import WidgetDefinition

_RENDER_TIMEOUT = 10.0
"""Maximum seconds to wait for one widget to produce an SVG."""

_POLL_INTERVAL = 0.1
"""Seconds between SVG checks while the widget renders."""

_WEBVIEW_WIDTH = 1200
"""Layout width for the offscreen widget view."""

_WEBVIEW_HEIGHT = 800
"""Layout height for the offscreen widget view."""

_SVG_ROOT = re.compile(r"<svg\b[^>]*>", re.IGNORECASE)
_VIEWBOX = re.compile(r'viewBox="([^"]+)"', re.IGNORECASE)
_VIEWBOX_PARTS = 4
_SIZE_ATTRIBUTES = re.compile(r'\s(?:width|height|style)="[^"]*"', re.IGNORECASE)
_CARD = """<div class="widget-placeholder" data-widget-id="{identifier}">.*?</div>"""
_EXPAND_ICON = (
    '<svg class="diagram-inline-expand-icon" viewBox="0 0 16 16" width="14" '
    'height="14" aria-hidden="true" focusable="false">'
    '<path d="M9 2h5v5M14 2 9 7M7 14H2V9M2 14l5-5" fill="none" '
    'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" '
    'stroke-linejoin="round"/></svg>'
)


class WidgetInlineRenderer:
    """Turn trusted widgets into inert SVG images for the page flow."""

    def __init__(self) -> None:
        """Create an empty cache and a lazily built sandbox."""
        self._webview: WebKit.WebView | None = None
        self._scripts: tuple[str, ...] | None = None
        self._cache: dict[tuple[str, bool, bool], str] = {}

    def render(
        self,
        widget: WidgetDefinition,
        *,
        dark: bool = False,
        high_contrast: bool = False,
    ) -> str | None:
        """Return an inline diagram figure, or None when no SVG is available."""
        key = (widget.widget_id, dark, high_contrast)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        svg = self._render_svg(widget, dark=dark, high_contrast=high_contrast)
        if not svg:
            return None
        figure = self._figure(widget, svg)
        self._cache[key] = figure
        return figure

    @staticmethod
    def replace_card(document: str, widget: WidgetDefinition, figure: str) -> str:
        """Replace a widget's fallback card with the inline figure."""
        pattern = re.compile(_CARD.format(identifier=re.escape(widget.widget_id)), re.DOTALL)
        return pattern.sub(lambda _match: figure, document, count=1)

    def _render_svg(
        self,
        widget: WidgetDefinition,
        *,
        dark: bool,
        high_contrast: bool,
    ) -> str:
        webview = self._sandbox(widget)
        webview.load_html(
            WidgetDocument.render(
                widget,
                dark=dark,
                high_contrast=high_contrast,
            ),
            "about:blank",
        )
        marker = f"{widget.widget_id}:{int(dark)}:{int(high_contrast)}"
        return self._extract_svg(webview, marker)

    def _sandbox(self, widget: WidgetDefinition) -> WebKit.WebView:
        if self._webview is not None and self._scripts == widget.user_scripts:
            return self._webview
        webview = WebKit.WebView()
        webview.set_size_request(_WEBVIEW_WIDTH, _WEBVIEW_HEIGHT)
        settings = webview.get_settings()
        settings.set_enable_javascript(True)
        settings.set_enable_javascript_markup(True)
        settings.set_enable_html5_database(False)
        settings.set_enable_html5_local_storage(False)
        settings.set_enable_webgl(False)
        settings.set_enable_webrtc(False)
        settings.set_enable_media(False)
        manager = webview.get_user_content_manager()
        for script in widget.user_scripts:
            manager.add_script(
                WebKit.UserScript.new(
                    script,
                    WebKit.UserContentInjectedFrames.ALL_FRAMES,
                    WebKit.UserScriptInjectionTime.START,
                    None,
                    None,
                ),
            )
        self._webview = webview
        self._scripts = widget.user_scripts
        return webview

    @staticmethod
    def _svg_script(marker: str) -> str:
        """Return a script that reads the SVG only for the expected render."""
        expected = json.dumps(marker)
        return (
            "(function () {"
            "  var marker = document.querySelector('meta[name=\"cartapacio-widget-marker\"]');"
            f"  if (!marker || marker.content !== {expected}) {{ return ''; }}"
            '  var svg = document.querySelector("svg");'
            '  return svg ? svg.outerHTML : "";'
            "})()"
        )

    @staticmethod
    def _extract_svg(webview: WebKit.WebView, marker: str) -> str:
        results: list[str] = []
        script = WidgetInlineRenderer._svg_script(marker)

        def evaluate() -> None:
            def finished(
                view: WebKit.WebView,
                result: Gio.AsyncResult,
                _user_data: object,
            ) -> None:
                try:
                    results.append(
                        view.evaluate_javascript_finish(result).to_string(),
                    )
                except Exception:  # noqa: BLE001
                    results.append("")

            webview.evaluate_javascript(
                script,
                -1,
                None,
                None,
                None,
                finished,
                None,
            )

        deadline = time.monotonic() + _RENDER_TIMEOUT
        next_check = 0.0
        while time.monotonic() < deadline:
            GLib.MainContext.default().iteration(False)
            if time.monotonic() >= next_check:
                evaluate()
                next_check = time.monotonic() + _POLL_INTERVAL
            if results and results[-1].startswith("<svg"):
                return results[-1]
            time.sleep(0.005)
        return ""

    @staticmethod
    def _figure(widget: WidgetDefinition, svg: str) -> str:
        identifier = html.escape(widget.widget_id, quote=True)
        title = html.escape(widget.title, quote=True)
        sized = WidgetInlineRenderer._size_svg(svg)
        encoded = base64.b64encode(sized.encode("utf-8")).decode("ascii")
        return (
            f'<figure class="diagram-inline" data-widget-id="{identifier}">'
            '<div class="diagram-inline-header">'
            f'<a class="diagram-inline-expand" href="cartapacio-widget:{identifier}" '
            f'aria-label="Expand {title}" title="Expand">'
            f"{_EXPAND_ICON}"
            "<span>Expand</span>"
            "</a>"
            "</div>"
            f'<img class="diagram-inline-image" '
            f'src="data:image/svg+xml;base64,{encoded}" alt="{title}">'
            "</figure>"
        )

    @staticmethod
    def _size_svg(svg: str) -> str:
        root = _SVG_ROOT.search(svg)
        if root is None:
            return svg
        viewbox = _VIEWBOX.search(root.group(0))
        if viewbox is None:
            return svg
        parts = [part for part in re.split(r"[,\s]+", viewbox.group(1).strip()) if part]
        if len(parts) != _VIEWBOX_PARTS:
            return svg
        width, height = parts[2], parts[3]
        cleaned = _SIZE_ATTRIBUTES.sub("", root.group(0))
        if cleaned.endswith("/>"):
            cleaned = f'{cleaned[:-2]} width="{width}" height="{height}"/>'
        else:
            cleaned = f'{cleaned[:-1]} width="{width}" height="{height}">'
        return f"{svg[: root.start()]}{cleaned}{svg[root.end() :]}"
