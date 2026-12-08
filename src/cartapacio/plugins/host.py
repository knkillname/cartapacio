# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Register plugins and dispatch their contributions without crashing.

The host is deliberately GTK-free. It records rejected registrations and
runtime failures as diagnostics, then lets the rest of the page render.
"""

from __future__ import annotations

import html
from dataclasses import dataclass
from typing import TYPE_CHECKING

from cartapacio.plugins.api import (
    PLUGIN_API_VERSION,
    DiagnosticLevel,
    FencedBlock,
    Heading,
    HtmlFragment,
    LinkTarget,
)

if TYPE_CHECKING:
    from collections.abc import Iterable, Mapping

    from markdown_it import MarkdownIt

    from cartapacio.plugins.api import (
        IndexProvider,
        MetadataField,
        PanelContribution,
        Plugin,
        PluginContext,
        PluginManifest,
        WidgetDefinition,
    )

_FAILURE_STYLE = """
.plugin-error {
  border: 1px solid #b3261e;
  border-radius: 6px;
  background: #fce8e6;
  color: #601410;
  padding: 0.75em 1em;
  margin: 0 0 1em;
}
.plugin-error strong { display: block; margin-bottom: 0.25em; }
.plugin-error p { margin: 0; }
body.dark .plugin-error {
  border-color: #f2b8b5;
  background: #31111d;
  color: #f9dedc;
}
body.high-contrast .plugin-error {
  border-color: #ffffff;
  background: #000000;
  color: #ffffff;
}
"""

_WIDGET_PLACEHOLDER_STYLE = """
.widget-placeholder {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1em;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--quote-bg);
  padding: 0.7em 0.9em;
  margin: 0 0 1em;
  color: var(--muted);
}
.widget-placeholder-text {
  display: flex;
  flex-direction: column;
  gap: 0.15em;
  min-width: 0;
}
.widget-placeholder strong { color: var(--fg); }
.widget-placeholder-text span { font-size: 0.9em; }
.widget-placeholder-open {
  flex: none;
  display: inline-flex;
  align-items: center;
  padding: 0.35em 0.7em;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--accent);
  font-weight: 600;
  text-decoration: none;
}
.widget-placeholder-open:hover,
.widget-placeholder-open:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.diagram-inline {
  position: relative;
  margin: 0 0 1em;
  padding: 0.9em 0.9em 0.75em;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--quote-bg);
}
.diagram-inline-header {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  margin-bottom: 0.35em;
}
.diagram-inline-image {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}
.diagram-inline-expand {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  padding: 0.25em 0.5em;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--accent);
  font-size: 0.85em;
  font-weight: 600;
  text-decoration: none;
}
.diagram-inline-expand-icon { flex: none; }
.diagram-inline-expand:hover,
.diagram-inline-expand:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
"""


@dataclass(frozen=True, slots=True)
class PluginDiagnostic:
    """One rejected registration or runtime failure."""

    plugin_id: str
    """Identifier of the plugin involved."""

    level: DiagnosticLevel
    """Severity of the diagnostic."""

    message: str
    """Readable explanation."""


class PluginHost:
    """Deterministic registry and safe dispatcher for plugin contributions."""

    def __init__(self, plugins: Iterable[Plugin] = ()) -> None:
        """Register the supplied plugins in order."""
        self._plugins: list[Plugin] = []
        self._diagnostics: list[PluginDiagnostic] = []
        for plugin in plugins:
            self.register(plugin)

    @property
    def plugins(self) -> tuple[Plugin, ...]:
        """Return registered plugins in deterministic identifier order."""
        return tuple(sorted(self._plugins, key=lambda plugin: plugin.manifest.plugin_id))

    @property
    def diagnostics(self) -> tuple[PluginDiagnostic, ...]:
        """Return unique diagnostics in registration and failure order."""
        return tuple(self._diagnostics)

    def add_diagnostic(
        self,
        plugin_id: str,
        message: str,
        level: DiagnosticLevel = DiagnosticLevel.ERROR,
    ) -> None:
        """Attach a diagnostic produced outside normal registration."""
        self._report(plugin_id, level, message)

    @property
    def has_markdown_extensions(self) -> bool:
        """Return whether any plugin registers inline Markdown syntax."""
        return any(plugin.markdown_extensions for plugin in self._plugins)

    @property
    def has_fenced_blocks(self) -> bool:
        """Return whether any plugin claims a fenced info string."""
        return any(plugin.fenced_blocks for plugin in self._plugins)

    @property
    def has_widget_fences(self) -> bool:
        """Return whether any plugin turns a fence into a widget."""
        return any(plugin.widget_fences for plugin in self._plugins)

    @property
    def has_token_contributions(self) -> bool:
        """Return whether any plugin decorates parsed tokens."""
        return any(
            plugin.html_classes or plugin.link_decorators or plugin.heading_decorators for plugin in self._plugins
        )

    @property
    def has_document_decorators(self) -> bool:
        """Return whether any plugin decorates the rendered document."""
        return any(plugin.document_decorators for plugin in self._plugins)

    def register(self, plugin: Plugin) -> bool:
        """Register one plugin, rejecting duplicates and incompatible APIs."""
        manifest = plugin.manifest
        if not manifest.plugin_id:
            self._report(
                manifest.plugin_id,
                DiagnosticLevel.ERROR,
                "plugin identifier must not be empty",
            )
            return False
        if manifest.api_version != PLUGIN_API_VERSION:
            self._report(
                manifest.plugin_id,
                DiagnosticLevel.ERROR,
                f"requires plugin API {manifest.api_version}; this build provides {PLUGIN_API_VERSION}",
            )
            return False
        if any(existing.manifest.plugin_id == manifest.plugin_id for existing in self._plugins):
            self._report(
                manifest.plugin_id,
                DiagnosticLevel.ERROR,
                "duplicate plugin identifier",
            )
            return False
        self._plugins.append(plugin)
        return True

    def install_markdown_extensions(self, markdown: MarkdownIt) -> None:
        """Install inline syntax extensions supplied by active plugins."""
        for plugin in self.plugins:
            for extension in plugin.markdown_extensions:
                try:
                    extension.install(markdown)
                except Exception as error:  # noqa: BLE001
                    self._report_failure(
                        plugin.manifest,
                        f"failed to install '{extension.name}' syntax",
                        error,
                    )

    def render_widget_fence(
        self,
        info: str,
        content: str,
        context: PluginContext,
    ) -> WidgetDefinition | None:
        """Render a claimed fence as a widget, if a plugin handles it."""
        block = FencedBlock(info=info, content=content)
        for plugin in self.plugins:
            for renderer in plugin.widget_fences:
                if info not in renderer.info_strings:
                    continue
                try:
                    return renderer.render(block, context)
                except Exception as error:  # noqa: BLE001
                    self._report_failure(
                        plugin.manifest,
                        f"failed to render '{info}' widget",
                        error,
                    )
                    return None
        return None

    def render_fence(
        self,
        info: str,
        content: str,
        context: PluginContext,
    ) -> str | None:
        """Render a claimed fence, or return none for the stock renderer."""
        block = FencedBlock(info=info, content=content)
        for plugin in self.plugins:
            for renderer in plugin.fenced_blocks:
                if info not in renderer.info_strings:
                    continue
                try:
                    return renderer.render(block, context)
                except Exception as error:  # noqa: BLE001
                    self._report_failure(plugin.manifest, f"failed to render '{info}' fence", error)
                    return self._failure(plugin.manifest.plugin_id, error)
        return None

    def transform_html(self, text: str, context: PluginContext) -> str:
        """Apply claimed raw-HTML transformations in plugin order."""
        current = text
        for plugin in self.plugins:
            for transformer in plugin.html_classes:
                try:
                    replacement = transformer.transform(HtmlFragment(text=current), context)
                except Exception as error:  # noqa: BLE001
                    self._report_failure(plugin.manifest, "failed to transform HTML", error)
                    continue
                if replacement is not None:
                    current = replacement
        return current

    def decorate_link(
        self,
        link: LinkTarget,
        context: PluginContext,
    ) -> Mapping[str, str]:
        """Merge link attributes from every plugin that decorates links."""
        attributes: dict[str, str] = {}
        for plugin in self.plugins:
            for decorator in plugin.link_decorators:
                try:
                    attributes.update(decorator.decorate(link, context))
                except Exception as error:  # noqa: BLE001
                    self._report_failure(plugin.manifest, "failed to decorate link", error)
        return attributes

    def decorate_heading(
        self,
        heading: Heading,
        context: PluginContext,
    ) -> Mapping[str, str]:
        """Merge heading attributes from every plugin that decorates headings."""
        attributes: dict[str, str] = {}
        for plugin in self.plugins:
            for decorator in plugin.heading_decorators:
                try:
                    attributes.update(decorator.decorate(heading, context))
                except Exception as error:  # noqa: BLE001
                    self._report_failure(plugin.manifest, "failed to decorate heading", error)
        return attributes

    def decorate_document(self, html: str, context: PluginContext) -> str:
        """Apply document decorators while preserving the last good HTML."""
        current = html
        for plugin in self.plugins:
            for decorator in plugin.document_decorators:
                try:
                    current = decorator.decorate(current, context)
                except Exception as error:  # noqa: BLE001
                    self._report_failure(plugin.manifest, "failed to decorate document", error)
        return current

    def style_sheet(self) -> str:
        """Return plugin CSS, including shared kernel styles."""
        if not self._plugins:
            return ""
        styles = [style for plugin in self.plugins for style in plugin.styles]
        styles.append(_FAILURE_STYLE)
        if self.has_widget_fences:
            styles.append(_WIDGET_PLACEHOLDER_STYLE)
        return "\n".join(style.strip("\n") for style in styles) + "\n"

    @property
    def metadata_fields(self) -> tuple[MetadataField, ...]:
        """Return metadata fields ordered by key and plugin identifier."""
        fields = [field for plugin in self.plugins for field in plugin.metadata_fields]
        return tuple(sorted(fields, key=lambda field: field.name))

    @property
    def index_providers(self) -> tuple[IndexProvider, ...]:
        """Return index providers ordered by name and plugin identifier."""
        providers = [provider for plugin in self.plugins for provider in plugin.index_providers]
        return tuple(sorted(providers, key=lambda provider: provider.name))

    @property
    def panels(self) -> tuple[PanelContribution, ...]:
        """Collect panels from every provider in deterministic order."""
        panels: list[PanelContribution] = []
        for plugin in self.plugins:
            for provider in plugin.panels:
                try:
                    panels.extend(provider.panels())
                except Exception as error:  # noqa: BLE001
                    self._report_failure(plugin.manifest, "failed to collect panels", error)
        return tuple(sorted(panels, key=lambda panel: (panel.position, panel.panel_id)))

    def _report_failure(
        self,
        manifest: PluginManifest,
        action: str,
        error: Exception,
    ) -> None:
        self._report(
            manifest.plugin_id,
            DiagnosticLevel.ERROR,
            f"{action}: {error}",
        )

    def _report(
        self,
        plugin_id: str,
        level: DiagnosticLevel,
        message: str,
    ) -> None:
        diagnostic = PluginDiagnostic(plugin_id=plugin_id, level=level, message=message)
        if diagnostic not in self._diagnostics:
            self._diagnostics.append(diagnostic)

    @staticmethod
    def _failure(plugin_id: str, error: Exception) -> str:
        identifier = html.escape(plugin_id, quote=True)
        message = html.escape(str(error))
        return (
            f'<div class="plugin-error" role="alert" data-plugin="{identifier}">'
            f"<strong>Plugin error: {html.escape(plugin_id)}</strong>"
            f"<p>{message}</p>"
            "</div>"
        )
