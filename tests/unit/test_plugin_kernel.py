# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the GTK-free plugin kernel."""

from __future__ import annotations

from typing import TYPE_CHECKING

import pytest
from markdown_it import MarkdownIt

from cartapacio.plugins.api import (
    PLUGIN_API_VERSION,
    DiagnosticLevel,
    FencedBlock,
    Heading,
    HtmlFragment,
    LinkTarget,
    PanelContribution,
    Plugin,
    PluginContext,
    PluginManifest,
)
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.host import PluginDiagnostic, PluginHost

if TYPE_CHECKING:
    from collections.abc import Iterable, Mapping

    from cartapacio.domain.pages.page import Page

pytestmark = pytest.mark.unit


def manifest(
    plugin_id: str = "demo",
    *,
    api_version: int = PLUGIN_API_VERSION,
) -> PluginManifest:
    """Build a manifest for a test plugin."""
    return PluginManifest(
        plugin_id=plugin_id,
        name=plugin_id.title(),
        version="1.0",
        api_version=api_version,
    )


class DiceRenderer:
    """Claim a `dice` fence and echo its body."""

    info_strings = frozenset({"dice"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Return deterministic HTML that includes the context path."""
        return f'<div class="dice" data-page="{context.page_path}">{block.content}</div>'


class ExplodingRenderer:
    """Fail while rendering a `boom` fence."""

    info_strings = frozenset({"boom"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Raise to exercise failure isolation."""
        del block, context
        message = "<bad>"
        raise RuntimeError(message)


class RecordingExtension:
    """Record that the host installed the extension."""

    name = "recording"

    def __init__(self) -> None:
        """Start uninstalled."""
        self.installed = False

    def install(self, markdown: MarkdownIt) -> None:
        """Remember the parser it received."""
        del markdown
        self.installed = True


class ExplodingExtension:
    """Fail while installing inline syntax."""

    name = "boom"

    def install(self, markdown: MarkdownIt) -> None:
        """Raise to exercise installation isolation."""
        del markdown
        message = "<bad>"
        raise RuntimeError(message)


class MarkTransformer:
    """Replace a claimed raw HTML span."""

    class_names = frozenset({"mark"})

    def transform(
        self,
        fragment: HtmlFragment,
        context: PluginContext,
    ) -> str | None:
        """Replace marked spans and ignore everything else."""
        del context
        if 'class="mark"' not in fragment.text:
            return None
        return fragment.text.replace('<span class="mark">', "<strong>").replace("</span>", "</strong>")


class ExplodingTransformer:
    """Fail while transforming raw HTML."""

    class_names = frozenset({"boom"})

    def transform(
        self,
        fragment: HtmlFragment,
        context: PluginContext,
    ) -> str | None:
        """Raise to exercise decorator isolation."""
        del fragment, context
        message = "transform failed"
        raise ValueError(message)


class LinkClassDecorator:
    """Add a class and destination marker to links."""

    def decorate(self, link: LinkTarget, context: PluginContext) -> Mapping[str, str]:
        """Return link attributes."""
        del context
        return {"class": "wiki-link", "data-destination": link.destination}


class HeadingAnchorDecorator:
    """Add a deterministic anchor to headings."""

    def decorate(self, heading: Heading, context: PluginContext) -> Mapping[str, str]:
        """Return heading attributes."""
        del context
        return {"id": f"heading-{heading.ordinal}"}


class ExplodingLinkDecorator:
    """Fail while decorating a link."""

    def decorate(self, link: LinkTarget, context: PluginContext) -> Mapping[str, str]:
        """Raise to exercise decorator isolation."""
        del link, context
        message = "link failed"
        raise RuntimeError(message)


class ExplodingDocumentDecorator:
    """Fail while decorating the rendered document."""

    def decorate(self, content: str, context: PluginContext) -> str:
        """Raise to exercise document isolation."""
        del content, context
        message = "document failed"
        raise RuntimeError(message)


class TagField:
    """Describe a `tags` front-matter field."""

    name = "tags"

    def accepts(self, value: object) -> bool:
        """Accept only a list value."""
        return isinstance(value, list)


class CountIndex:
    """Count pages in the supplied iterable."""

    name = "count"

    def build(self, pages: Iterable[Page]) -> object:
        """Return the page count."""
        return len(list(pages))


class FixedPanels:
    """Contribute two panels in reverse position order."""

    def panels(self) -> Iterable[PanelContribution]:
        """Return the panel contributions."""
        return (
            PanelContribution(panel_id="z", title="Z", position=20),
            PanelContribution(panel_id="a", title="A", position=10),
        )


class ExplodingPanels:
    """Fail while collecting panels."""

    def panels(self) -> Iterable[PanelContribution]:
        """Raise to exercise panel isolation."""
        message = "panels failed"
        raise RuntimeError(message)


class TestRegistration:
    """Plugin registration is deterministic and defensive."""

    def test_built_in_registry_is_valid(self) -> None:
        """The shipped plugin registry registers without diagnostics."""
        host = BuiltInPlugins.host()
        assert tuple(plugin.manifest.plugin_id for plugin in host.plugins) == (
            "equations",
            "mermaid",
            "table-of-contents",
        )
        assert host.diagnostics == ()

    def test_rejects_duplicate_identifiers(self) -> None:
        """Only the first plugin with an identifier is active."""
        first = Plugin(manifest=manifest("duplicate"))
        second = Plugin(manifest=manifest("duplicate"))
        host = PluginHost((first, second))
        assert host.plugins == (first,)
        assert host.diagnostics == (
            PluginDiagnostic(
                plugin_id="duplicate",
                level=DiagnosticLevel.ERROR,
                message="duplicate plugin identifier",
            ),
        )

    def test_rejects_incompatible_api_versions(self) -> None:
        """A different API major version is rejected with a diagnostic."""
        plugin = Plugin(manifest=manifest("future", api_version=PLUGIN_API_VERSION + 1))
        host = PluginHost((plugin,))
        assert host.plugins == ()
        assert host.diagnostics[0].plugin_id == "future"
        assert "provides" in host.diagnostics[0].message

    def test_rejects_empty_identifiers(self) -> None:
        """An empty identifier is rejected before it can be sorted."""
        host = PluginHost((Plugin(manifest=manifest("")),))
        assert host.plugins == ()
        assert host.diagnostics[0].message == "plugin identifier must not be empty"

    def test_orders_plugins_by_identifier(self) -> None:
        """Registration order does not change the exposed order."""
        alpha = Plugin(manifest=manifest("alpha"))
        beta = Plugin(manifest=manifest("beta"))
        host = PluginHost((beta, alpha))
        assert tuple(plugin.manifest.plugin_id for plugin in host.plugins) == (
            "alpha",
            "beta",
        )


class TestBuiltInSelection:
    """The static registry filters disabled identifiers."""

    def test_disabled_plugin_is_excluded(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A disabled built-in does not reach the host."""
        alpha = Plugin(manifest=manifest("alpha"))
        beta = Plugin(manifest=manifest("beta"))
        monkeypatch.setattr(BuiltInPlugins, "_PLUGINS", (alpha, beta))
        host = BuiltInPlugins.host(frozenset({"alpha"}))
        assert tuple(plugin.manifest.plugin_id for plugin in host.plugins) == ("beta",)

    def test_all_built_ins_are_enabled_by_default(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """An empty disabled set keeps every built-in."""
        alpha = Plugin(manifest=manifest("alpha"))
        beta = Plugin(manifest=manifest("beta"))
        monkeypatch.setattr(BuiltInPlugins, "_PLUGINS", (alpha, beta))
        host = BuiltInPlugins.host()
        assert tuple(plugin.manifest.plugin_id for plugin in host.plugins) == (
            "alpha",
            "beta",
        )


class TestContributions:
    """Each contribution kind is dispatched deterministically."""

    def test_installs_markdown_extensions(self) -> None:
        """Inline syntax extensions are installed on the parser."""
        extension = RecordingExtension()
        host = PluginHost(
            (Plugin(manifest=manifest(), markdown_extensions=(extension,)),),
        )
        assert host.has_markdown_extensions
        host.install_markdown_extensions(MarkdownIt("commonmark"))
        assert extension.installed

    def test_renders_a_claimed_fence_with_context(self) -> None:
        """A claimed fence uses the plugin renderer and receives page context."""
        host = PluginHost((Plugin(manifest=manifest(), fenced_blocks=(DiceRenderer(),)),))
        context = PluginContext(page_path="Notes/Game")
        rendered = host.render_fence("dice", "4", context)
        assert rendered == '<div class="dice" data-page="Notes/Game">4</div>'

    def test_leaves_unknown_fences_to_the_stock_renderer(self) -> None:
        """An unclaimed info string is not handled by the host."""
        host = PluginHost((Plugin(manifest=manifest(), fenced_blocks=(DiceRenderer(),)),))
        assert host.render_fence("python", "print(1)", PluginContext()) is None

    def test_transforms_claimed_html(self) -> None:
        """Raw HTML transformers can replace a fragment."""
        host = PluginHost((Plugin(manifest=manifest(), html_classes=(MarkTransformer(),)),))
        rendered = host.transform_html(
            '<span class="mark">note</span>',
            PluginContext(),
        )
        assert rendered == "<strong>note</strong>"

    def test_decorates_links(self) -> None:
        """Link decorators merge attributes."""
        host = PluginHost((Plugin(manifest=manifest(), link_decorators=(LinkClassDecorator(),)),))
        attributes = host.decorate_link(
            LinkTarget(destination="Projects/Roadmap.md"),
            PluginContext(),
        )
        assert attributes == {
            "class": "wiki-link",
            "data-destination": "Projects/Roadmap.md",
        }

    def test_decorates_headings(self) -> None:
        """Heading decorators merge attributes."""
        host = PluginHost(
            (Plugin(manifest=manifest(), heading_decorators=(HeadingAnchorDecorator(),)),),
        )
        attributes = host.decorate_heading(
            Heading(level=2, text="Details", ordinal=3),
            PluginContext(),
        )
        assert attributes == {"id": "heading-3"}

    def test_exposes_metadata_index_and_panel_contributions(self) -> None:
        """Metadata, index, and panel hooks are listed in deterministic order."""
        host = PluginHost(
            (
                Plugin(
                    manifest=manifest("zeta"),
                    metadata_fields=(TagField(),),
                    index_providers=(CountIndex(),),
                    panels=(FixedPanels(),),
                ),
            ),
        )
        assert tuple(field.name for field in host.metadata_fields) == ("tags",)
        assert tuple(provider.name for provider in host.index_providers) == ("count",)
        assert tuple(panel.panel_id for panel in host.panels) == ("a", "z")

    def test_styles_include_failure_callout(self) -> None:
        """Plugin CSS and the shared failure style are present only with plugins."""
        assert PluginHost().style_sheet() == ""
        host = PluginHost(
            (Plugin(manifest=manifest(), styles=(".dice { color: red; }",)),),
        )
        assert ".dice { color: red; }" in host.style_sheet()
        assert ".plugin-error" in host.style_sheet()


class TestFailureIsolation:
    """A broken contribution cannot stop the page or the host."""

    def test_markdown_extension_failure_is_reported(self) -> None:
        """A failing inline syntax extension leaves the parser usable."""
        host = PluginHost(
            (Plugin(manifest=manifest("broken"), markdown_extensions=(ExplodingExtension(),)),),
        )
        host.install_markdown_extensions(MarkdownIt("commonmark"))
        assert host.diagnostics[0].message == "failed to install 'boom' syntax: <bad>"

    def test_fence_failure_becomes_an_escaped_callout(self) -> None:
        """A failing fence renderer returns a visible, escaped error callout."""
        host = PluginHost(
            (Plugin(manifest=manifest("broken<id>"), fenced_blocks=(ExplodingRenderer(),)),),
        )
        rendered = host.render_fence("boom", "content", PluginContext())
        assert rendered is not None
        assert 'class="plugin-error"' in rendered
        assert 'role="alert"' in rendered
        assert "broken&lt;id&gt;" in rendered
        assert "&lt;bad&gt;" in rendered
        assert "<bad>" not in rendered
        assert host.diagnostics == (
            PluginDiagnostic(
                plugin_id="broken<id>",
                level=DiagnosticLevel.ERROR,
                message="failed to render 'boom' fence: <bad>",
            ),
        )

    def test_html_failure_leaves_the_fragment_unchanged(self) -> None:
        """A failing transformer leaves the current HTML untouched."""
        host = PluginHost(
            (Plugin(manifest=manifest("broken"), html_classes=(ExplodingTransformer(),)),),
        )
        assert host.transform_html("<b>kept</b>", PluginContext()) == "<b>kept</b>"
        assert host.diagnostics[0].message == "failed to transform HTML: transform failed"

    def test_link_failure_leaves_the_link_unchanged(self) -> None:
        """A failing link decorator contributes no attributes."""
        host = PluginHost(
            (Plugin(manifest=manifest("broken"), link_decorators=(ExplodingLinkDecorator(),)),),
        )
        assert host.decorate_link(LinkTarget("Page.md"), PluginContext()) == {}
        assert host.diagnostics[0].message == "failed to decorate link: link failed"

    def test_document_failure_leaves_the_content_unchanged(self) -> None:
        """A failing document decorator keeps the last good content."""
        host = PluginHost(
            (
                Plugin(
                    manifest=manifest("broken"),
                    document_decorators=(ExplodingDocumentDecorator(),),
                ),
            ),
        )
        assert host.decorate_document("<p>kept</p>", PluginContext()) == "<p>kept</p>"
        assert host.diagnostics[0].message == "failed to decorate document: document failed"

    def test_panel_failure_is_reported(self) -> None:
        """A failing panel provider does not break other contributions."""
        host = PluginHost(
            (Plugin(manifest=manifest("broken"), panels=(ExplodingPanels(),)),),
        )
        assert host.panels == ()
        assert host.diagnostics[0].message == "failed to collect panels: panels failed"

    def test_diagnostics_are_deduplicated(self) -> None:
        """Repeated renders do not grow diagnostics without bound."""
        host = PluginHost(
            (Plugin(manifest=manifest("broken"), html_classes=(ExplodingTransformer(),)),),
        )
        for _ in range(3):
            host.transform_html("<b>x</b>", PluginContext())
        assert len(host.diagnostics) == 1
