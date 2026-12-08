# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Stable, GTK-free contract for Cartapacio plugin contributions.

The kernel decorates or claims constructs that CommonMark already produces and
installs explicitly registered inline syntax when a plugin needs it. It never
executes page scripts or loads remote assets.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from collections.abc import Iterable, Mapping

    from markdown_it import MarkdownIt

    from cartapacio.domain.pages.page import Page

PLUGIN_API_VERSION = 1
"""Plugin API major version implemented by this build."""

MIN_WIDGET_HEIGHT = 120
"""Smallest fixed widget pane height in pixels."""

MAX_WIDGET_HEIGHT = 640
"""Largest fixed widget pane height in pixels."""

DEFAULT_WIDGET_HEIGHT = 320
"""Default fixed widget pane height in pixels."""


class DiagnosticLevel(StrEnum):
    """Severity of a plugin diagnostic."""

    WARNING = "warning"
    ERROR = "error"


@dataclass(frozen=True, slots=True)
class PluginManifest:
    """Identity and compatibility information for one plugin."""

    plugin_id: str
    """Stable identifier used in diagnostics and preferences."""

    name: str
    """Human-readable plugin name."""

    version: str
    """Plugin version string."""

    author: str = ""
    """Plugin author shown in consent and diagnostics."""

    api_version: int = PLUGIN_API_VERSION
    """Plugin API major version the plugin implements."""

    description: str = ""
    """Short explanation shown in plugin surfaces."""

    capabilities: frozenset[str] = frozenset()
    """Declared capability labels for consent and diagnostics."""


@dataclass(frozen=True, slots=True)
class PluginContext:
    """Per-render information shared with plugin contributions."""

    page_path: str = ""
    """Vault-relative path of the page being rendered."""

    dark: bool = False
    """Whether the preview uses the dark appearance."""

    high_contrast: bool = False
    """Whether the preview uses the high-contrast appearance."""

    toc_requested: bool = False
    """Whether the page opted into a generated table of contents."""

    headings: tuple[Heading, ...] = ()
    """Headings collected from the rendered page."""


@dataclass(frozen=True, slots=True)
class FencedBlock:
    """A standard fenced code block claimed by a plugin."""

    info: str
    """First word of the fence info string."""

    content: str
    """Fence body without the surrounding fence markers."""


@dataclass(frozen=True, slots=True)
class WidgetDefinition:
    """A trusted widget produced by a fenced-block contribution."""

    widget_id: str
    """Stable identifier used in diagnostics and tests."""

    title: str
    """Human-readable title and accessible name."""

    html: str
    """Trusted app-owned HTML, including any inline widget script."""

    height: int = DEFAULT_WIDGET_HEIGHT
    """Requested fixed pane height in pixels."""

    user_scripts: tuple[str, ...] = ()
    """App-owned scripts injected into the widget view."""

    @property
    def pane_height(self) -> int:
        """Return the clamped fixed height."""
        return max(MIN_WIDGET_HEIGHT, min(MAX_WIDGET_HEIGHT, self.height))


@dataclass(frozen=True, slots=True)
class HtmlFragment:
    """A raw HTML fragment emitted by the Markdown parser."""

    text: str
    """Original fragment text."""


@dataclass(frozen=True, slots=True)
class LinkTarget:
    """A standard Markdown link about to be rendered."""

    destination: str
    """Link destination as written in the page."""

    title: str = ""
    """Optional link title."""


@dataclass(frozen=True, slots=True)
class Heading:
    """A standard Markdown heading about to be rendered."""

    level: int
    """Heading level from 1 to 6."""

    text: str
    """Heading source text."""

    ordinal: int
    """Zero-based position among the page headings."""

    anchor: str = ""
    """Stable identifier for the rendered heading."""


@dataclass(frozen=True, slots=True)
class PanelContribution:
    """A UI panel or dialog a plugin makes available."""

    panel_id: str
    """Stable panel identifier."""

    title: str
    """Panel title shown to the user."""

    description: str = ""
    """Short explanation of the panel."""

    icon_name: str = ""
    """Optional icon name for the panel entry."""

    position: int = 100
    """Sort position; lower values appear first."""


class MarkdownExtension(Protocol):
    """Install explicitly registered inline syntax into the Markdown parser."""

    name: str
    """Stable extension name used in diagnostics."""

    def install(self, markdown: MarkdownIt) -> None:
        """Register parser and render rules on a Markdown-it instance."""
        ...  # pragma: no cover


class FencedBlockRenderer(Protocol):
    """Render a fenced block whose info string the plugin claims."""

    info_strings: frozenset[str]
    """Info strings claimed by this renderer."""

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Return safe HTML for the block."""
        ...  # pragma: no cover


class WidgetFenceRenderer(Protocol):
    """Render a fenced block as an app-owned widget pane."""

    info_strings: frozenset[str]
    """Info strings claimed by this widget renderer."""

    def render(
        self,
        block: FencedBlock,
        context: PluginContext,
    ) -> WidgetDefinition | None:
        """Return a widget definition, or none to leave the fence alone."""
        ...  # pragma: no cover


class HtmlClassTransformer(Protocol):
    """Replace raw HTML that carries classes the plugin claims."""

    class_names: frozenset[str]
    """HTML classes claimed by this transformer."""

    def transform(
        self,
        fragment: HtmlFragment,
        context: PluginContext,
    ) -> str | None:
        """Return replacement HTML, or none to leave the fragment unchanged."""
        ...  # pragma: no cover


class LinkDecorator(Protocol):
    """Add attributes to a standard Markdown link."""

    def decorate(
        self,
        link: LinkTarget,
        context: PluginContext,
    ) -> Mapping[str, str]:
        """Return attributes to merge into the link token."""
        ...  # pragma: no cover


class HeadingDecorator(Protocol):
    """Add attributes to a standard Markdown heading."""

    def decorate(
        self,
        heading: Heading,
        context: PluginContext,
    ) -> Mapping[str, str]:
        """Return attributes to merge into the heading token."""
        ...  # pragma: no cover


class DocumentDecorator(Protocol):
    """Add generated page furniture around the rendered content."""

    def decorate(self, content: str, context: PluginContext) -> str:
        """Return the content with any generated furniture."""
        ...  # pragma: no cover


class MetadataField(Protocol):
    """Describe a front-matter field accepted by semantic page data."""

    name: str
    """Front-matter key."""

    def accepts(self, value: object) -> bool:
        """Return whether the field value is valid."""
        ...  # pragma: no cover


class IndexProvider(Protocol):
    """Build a derived index from the vault's pages."""

    name: str
    """Stable index name."""

    def build(self, pages: Iterable[Page]) -> object:
        """Return the provider's index data."""
        ...  # pragma: no cover


class PanelProvider(Protocol):
    """Expose UI panels for the current application state."""

    def panels(self) -> Iterable[PanelContribution]:
        """Return the panels this plugin contributes."""
        ...  # pragma: no cover


@dataclass(frozen=True, slots=True)
class Plugin:
    """A plugin manifest and every contribution it makes."""

    manifest: PluginManifest
    """Identity and compatibility information."""

    markdown_extensions: tuple[MarkdownExtension, ...] = ()
    """Explicit inline-syntax extensions for the Markdown parser."""

    fenced_blocks: tuple[FencedBlockRenderer, ...] = ()
    """Renderers for standard fenced info strings."""

    widget_fences: tuple[WidgetFenceRenderer, ...] = ()
    """Renderers that turn a standard fence into an app-owned widget."""

    html_classes: tuple[HtmlClassTransformer, ...] = ()
    """Transformers for raw HTML carrying claimed classes."""

    link_decorators: tuple[LinkDecorator, ...] = ()
    """Decorators for standard Markdown links."""

    heading_decorators: tuple[HeadingDecorator, ...] = ()
    """Decorators for standard Markdown headings."""

    document_decorators: tuple[DocumentDecorator, ...] = ()
    """Decorators for generated page furniture."""

    metadata_fields: tuple[MetadataField, ...] = ()
    """Front-matter fields the plugin understands."""

    index_providers: tuple[IndexProvider, ...] = ()
    """Derived indexes the plugin builds."""

    styles: tuple[str, ...] = ()
    """CSS fragments scoped to preview content."""

    panels: tuple[PanelProvider, ...] = ()
    """UI panels the plugin contributes."""
