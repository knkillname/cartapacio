# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the GTK-free Markdown preview renderer."""

from collections.abc import Mapping

import pytest

from cartapacio.plugins.api import (
    FencedBlock,
    FencedBlockRenderer,
    Heading,
    HeadingDecorator,
    LinkDecorator,
    LinkTarget,
    Plugin,
    PluginContext,
    PluginManifest,
)
from cartapacio.plugins.host import PluginHost
from cartapacio.preview.renderer import CONTENT_SECURITY_POLICY, PreviewRenderer

pytestmark = pytest.mark.unit


class PreviewFence:
    """Render a `note` fence with the page path."""

    info_strings = frozenset({"note"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Return a marked block."""
        return f'<aside class="note" data-page="{context.page_path}">{block.content}</aside>'


class PreviewLink:
    """Mark standard links."""

    def decorate(self, link: LinkTarget, context: PluginContext) -> Mapping[str, str]:
        """Return a link class."""
        del link, context
        return {"class": "decorated"}


class PreviewHeading:
    """Add an identifier to headings."""

    def decorate(self, heading: Heading, context: PluginContext) -> Mapping[str, str]:
        """Return the heading identifier."""
        del context
        return {"id": f"section-{heading.ordinal}"}


class PreviewFailure:
    """Fail while rendering a `broken` fence."""

    info_strings = frozenset({"broken"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        """Raise to exercise preview isolation."""
        del block, context
        message = "preview failed"
        raise RuntimeError(message)


def plugin(
    plugin_id: str = "demo",
    *,
    fences: tuple[FencedBlockRenderer, ...] = (),
    links: tuple[LinkDecorator, ...] = (),
    headings: tuple[HeadingDecorator, ...] = (),
    styles: tuple[str, ...] = (),
) -> Plugin:
    """Build a test plugin with the supplied contributions."""
    return Plugin(
        manifest=PluginManifest(
            plugin_id=plugin_id,
            name=plugin_id.title(),
            version="1.0",
        ),
        fenced_blocks=fences,
        link_decorators=links,
        heading_decorators=headings,
        styles=styles,
    )


class TestGfmRendering:
    """The renderer supports the documented GFM constructs."""

    def test_renders_a_table(self) -> None:
        """A GFM table becomes an HTML table."""
        html = PreviewRenderer().render("| A | B |\n|---|---|\n| 1 | 2 |\n")
        assert "<table>" in html
        assert "<th>A</th>" in html
        assert "<td>1</td>" in html

    def test_renders_task_lists(self) -> None:
        """Task markers become disabled checkboxes."""
        html = PreviewRenderer().render("- [ ] todo\n- [x] done\n")
        assert 'type="checkbox"' in html
        assert "checked" in html
        assert "todo" in html
        assert "done" in html

    def test_renders_fenced_code(self) -> None:
        """Fenced code keeps its language class."""
        html = PreviewRenderer().render("```python\nprint(1)\n```\n")
        assert '<pre><code class="language-python">' in html
        assert "print(1)" in html

    def test_renders_strikethrough(self) -> None:
        """GFM strikethrough is enabled."""
        html = PreviewRenderer().render("~~gone~~\n")
        assert "<s>gone</s>" in html

    def test_preserves_raw_html(self) -> None:
        """Raw HTML is rendered as markup."""
        html = PreviewRenderer().render("<div>raw</div>\n")
        assert "<div>raw</div>" in html


class TestSandbox:
    """The rendered document is sandboxed and adaptable."""

    def test_includes_a_strict_csp(self) -> None:
        """The document carries the strict content security policy."""
        html = PreviewRenderer().render("# Title\n")
        assert CONTENT_SECURITY_POLICY in html
        assert "default-src 'none'" in html
        assert "default-src *" not in html

    def test_blocks_remote_images(self) -> None:
        """The CSP allows only local and data images."""
        html = PreviewRenderer().render("![remote](https://example.com/pic.png)\n")
        assert "img-src file: data:" in html
        assert "https://example.com/pic.png" in html

    def test_dark_and_high_contrast_classes(self) -> None:
        """Appearance flags become body classes."""
        html = PreviewRenderer().render(
            "# Title\n",
            dark=True,
            high_contrast=True,
        )
        assert 'class="markdown-body dark high-contrast"' in html
        assert "--bg: #000000" in html

    def test_default_appearance_is_light(self) -> None:
        """The default body has no dark or contrast class."""
        html = PreviewRenderer().render("# Title\n")
        assert 'class="markdown-body"' in html

    def test_leaves_links_alone_without_a_page_path(self) -> None:
        """Without a page path, destinations are left for WebKit to resolve."""
        html = PreviewRenderer().render("[Roadmap](Projects/Roadmap.md)\n")
        assert 'href="Projects/Roadmap.md"' in html

    def test_resolves_links_relative_to_the_page_directory(self) -> None:
        """A parent-relative link becomes a Wiki Folder relative link."""
        html = PreviewRenderer().render(
            "[Dulcinea](../Projects/DulcineaDisenchantment.md)\n",
            page_path="Chronicles/CaveOfMontesinos",
        )
        assert 'href="Projects/DulcineaDisenchantment.md"' in html

    def test_resolves_root_style_links_inside_the_vault(self) -> None:
        """A root-style link becomes a Wiki Folder relative link."""
        html = PreviewRenderer().render(
            "[Roadmap](/Projects/Roadmap.md)\n",
            page_path="Home",
        )
        assert 'href="Projects/Roadmap.md"' in html

    def test_resolves_relative_images(self) -> None:
        """Relative image sources follow the page directory."""
        html = PreviewRenderer().render(
            "![Picture](diagram.png)\n",
            page_path="People/DonQuixote",
        )
        assert 'src="People/diagram.png"' in html

    def test_resolves_raw_html_urls(self) -> None:
        """Raw HTML links and images follow the page directory."""
        html = PreviewRenderer().render(
            '<a href="../Projects/Roadmap.md">Roadmap</a><img src="diagram.png" alt="Picture">\n',
            page_path="People/DonQuixote",
        )
        assert 'href="Projects/Roadmap.md"' in html
        assert 'src="People/diagram.png"' in html

    def test_keeps_fragments_and_external_urls(self) -> None:
        """Fragments and absolute URLs are not rewritten."""
        html = PreviewRenderer().render(
            "[Top](#top) [Site](https://example.com/x.md)\n",
            page_path="People/DonQuixote",
        )
        assert 'href="#top"' in html
        assert 'href="https://example.com/x.md"' in html

    def test_keeps_directory_targets(self) -> None:
        """A trailing slash stays a directory target."""
        html = PreviewRenderer().render(
            "[Section](../Projects/)\n",
            page_path="Chronicles/Cave",
        )
        assert 'href="Projects/"' in html

    def test_ignores_attributes_that_merely_contain_href(self) -> None:
        """Only the href and src attributes are rewritten."""
        html = PreviewRenderer().render(
            '<a data-href="../Projects/Roadmap.md">Roadmap</a>\n',
            page_path="People/DonQuixote",
        )
        assert 'data-href="../Projects/Roadmap.md"' in html

    def test_keeps_external_links(self) -> None:
        """External destinations remain absolute."""
        html = PreviewRenderer().render("[Example](https://example.com)\n")
        assert 'href="https://example.com"' in html

    def test_renders_an_empty_body(self) -> None:
        """An empty body still produces a valid document."""
        html = PreviewRenderer().render("")
        assert "<!DOCTYPE html>" in html
        assert '<main id="main-content">' in html


class TestPluginPipeline:
    """The preview applies plugin contributions without changing the sandbox."""

    def test_renders_a_claimed_fence_with_page_context(self) -> None:
        """A claimed info string uses the plugin renderer and receives the page path."""
        host = PluginHost((plugin(fences=(PreviewFence(),)),))
        html = PreviewRenderer(host).render("```note\nhello\n```\n", page_path="Notes/Demo")
        assert '<aside class="note" data-page="Notes/Demo">hello\n</aside>' in html

    def test_unknown_fence_stays_a_code_block(self) -> None:
        """A plugin host does not claim unrelated info strings."""
        host = PluginHost((plugin(fences=(PreviewFence(),)),))
        html = PreviewRenderer(host).render("```python\nprint(1)\n```\n")
        assert '<pre><code class="language-python">' in html

    def test_decorates_links_and_headings(self) -> None:
        """Link and heading decorators reach the rendered tokens."""
        host = PluginHost(
            (plugin(links=(PreviewLink(),), headings=(PreviewHeading(),)),),
        )
        html = PreviewRenderer(host).render("[Roadmap](Projects/Roadmap.md)\n\n## Details\n")
        assert 'class="decorated"' in html
        assert 'id="section-0"' in html

    def test_failure_is_visible_and_does_not_stop_the_page(self) -> None:
        """A failing plugin renders a callout while other content survives."""
        host = PluginHost((plugin("broken", fences=(PreviewFailure(),)),))
        html = PreviewRenderer(host).render(
            "# Kept\n\n```broken\nsource\n```\n\nAfter\n",
        )
        assert "<h1>Kept</h1>" in html
        assert "After" in html
        assert 'class="plugin-error"' in html
        assert "Plugin error: broken" in html
        assert "preview failed" in html

    def test_plugin_styles_are_scoped_to_plugins(self) -> None:
        """Plugin CSS appears only when a plugin contributes it."""
        without = PreviewRenderer().render("# Title\n")
        with_plugin = PreviewRenderer(
            PluginHost((plugin(styles=(".note { color: red; }",)),)),
        ).render("# Title\n")
        assert ".note { color: red; }" not in without
        assert ".note { color: red; }" in with_plugin

    def test_plugin_output_does_not_change_the_csp(self) -> None:
        """Plugin rendering keeps the strict content security policy."""
        host = PluginHost((plugin(fences=(PreviewFence(),)),))
        html = PreviewRenderer(host).render("```note\nhello\n```\n")
        assert CONTENT_SECURITY_POLICY in html
        assert "script-src" not in html
