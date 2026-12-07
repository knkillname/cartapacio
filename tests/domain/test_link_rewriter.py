# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for byte-exact link rewriting."""

import datetime

import pytest

from cartapacio.domain.links.resolver import VaultIndex
from cartapacio.domain.links.rewriter import LinkRewriter, LinkTargetMap
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.domain.vaults.tree import (
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner

pytestmark = pytest.mark.domain

CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


class Documents:
    """Build a vault and rewriter for rewriting tests."""

    @classmethod
    def entry(cls, slug: str) -> VaultPageEntry:
        """Return a page entry."""
        return VaultPageEntry(page=Page.create(Slug(slug), CREATED))

    @classmethod
    def tree(cls) -> VaultTree:
        """Return a tree with pages, a section, and one asset."""
        nested = VaultSection(
            name="Nested",
            path=VaultPath("Nested"),
            pages=(cls.entry("Nested/Child"),),
        )
        projects = VaultSection(
            name="Projects",
            path=VaultPath("Projects"),
            pages=(cls.entry("Projects/Roadmap"),),
        )
        root = VaultSection(
            name="root",
            path=VaultPath.root(),
            sections=(nested, projects),
            pages=(cls.entry("Source"), cls.entry("Target")),
            assets=(VaultAsset(path=VaultPath("assets/pic.png")),),
        )
        return VaultTree(root=root)

    @classmethod
    def rewriter(cls, targets: LinkTargetMap | None = None) -> LinkRewriter:
        """Return a rewriter over the test tree."""
        return LinkRewriter(
            SourceSpanLinkScanner(),
            VaultIndex(cls.tree()),
            targets or LinkTargetMap(),
        )

    @classmethod
    def rewrite(
        cls,
        document: str,
        targets: LinkTargetMap | None = None,
        *,
        source: str = "Source",
        new_source: str | None = None,
    ) -> str:
        """Return only the rewritten document."""
        result = cls.rewriter(targets).rewrite(
            Slug(source),
            Slug(new_source or source),
            document,
        )
        return result.document


class TestPageRewrites:
    """Mapped page destinations are rebuilt with their style."""

    def test_rewrites_a_sibling_page(self) -> None:
        """A relative page link keeps its relative style."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        assert Documents.rewrite("[Target](Target.md)", targets) == "[Target](Renamed.md)"

    def test_rewrites_a_root_page(self) -> None:
        """A root link keeps its leading slash."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        assert Documents.rewrite("[Target](/Target.md)", targets) == "[Target](/Renamed.md)"

    def test_rewrites_from_a_moved_source(self) -> None:
        """Relative destinations use the new source directory."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        result = Documents.rewrite(
            "[Target](../Target.md)",
            targets,
            source="Nested/Child",
            new_source="Other/Child",
        )
        assert result == "[Target](../Renamed.md)"

    def test_preserves_an_extensionless_page(self) -> None:
        """A page addressed without .md stays extensionless."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        assert Documents.rewrite("[Target](Target)", targets) == "[Target](Renamed)"

    def test_preserves_fragment_title_and_query(self) -> None:
        """Only the path bytes change."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        document = '[Titled](Target.md?mode=print#part "Title")'
        assert Documents.rewrite(document, targets) == ('[Titled](Renamed.md?mode=print#part "Title")')

    def test_preserves_angle_brackets(self) -> None:
        """Angle brackets remain outside the destination span."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        assert Documents.rewrite("[Target](<Target.md>)", targets) == "[Target](<Renamed.md>)"


class TestAssetAndDirectoryRewrites:
    """Mapped assets and directories are rebuilt."""

    def test_rewrites_an_image_asset(self) -> None:
        """An image keeps its marker and text."""
        targets = LinkTargetMap(
            assets={VaultPath("assets/pic.png"): VaultPath("assets/new.png")},
        )
        assert Documents.rewrite("![Picture](assets/pic.png)", targets) == ("![Picture](assets/new.png)")

    def test_rewrites_a_directory(self) -> None:
        """A directory keeps its trailing slash."""
        targets = LinkTargetMap(
            directories={VaultPath("Projects"): VaultPath("Archive")},
        )
        assert Documents.rewrite("[Projects](Projects/)", targets) == "[Projects](Archive/)"

    def test_leaves_an_unmapped_asset(self) -> None:
        """An asset without a mapping is untouched."""
        document = "![Picture](assets/pic.png)"
        assert Documents.rewrite(document, LinkTargetMap()) == document

    def test_leaves_an_unmapped_directory(self) -> None:
        """A directory without a mapping is untouched."""
        document = "[Projects](Projects/)"
        assert Documents.rewrite(document, LinkTargetMap()) == document


class TestPreservation:
    """The rewriter changes only destination bytes."""

    def test_preserves_crlf(self) -> None:
        """CRLF outside the destination remains unchanged."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        document = "[Target](Target.md)\r\nNext\r\n"
        assert Documents.rewrite(document, targets) == "[Target](Renamed.md)\r\nNext\r\n"

    def test_rewrites_multiple_links(self) -> None:
        """Reverse splicing keeps different-length destinations correct."""
        targets = LinkTargetMap(
            pages={Slug("Target"): Slug("Longer/Renamed")},
            assets={VaultPath("assets/pic.png"): VaultPath("assets/new.png")},
        )
        document = "[A](Target.md) and ![B](assets/pic.png)"
        assert Documents.rewrite(document, targets) == ("[A](Longer/Renamed.md) and ![B](assets/new.png)")

    def test_rewrites_a_reference_definition_once(self) -> None:
        """Two uses share one definition and the definition changes once."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        document = "[One][target] and [Two][target]\n\n[target]: Target.md\n"
        expected = "[One][target] and [Two][target]\n\n[target]: Renamed.md\n"
        assert Documents.rewrite(document, targets) == expected


class TestUnchangedLinks:
    """Broken, external, and raw HTML links stay untouched."""

    def test_leaves_a_broken_link(self) -> None:
        """An unresolved destination is not guessed."""
        document = "[Missing](Missing.md)"
        assert (
            Documents.rewrite(
                document,
                LinkTargetMap(pages={Slug("Target"): Slug("Renamed")}),
            )
            == document
        )

    def test_leaves_an_external_link(self) -> None:
        """External destinations are never rewritten."""
        document = "[External](https://example.com)"
        assert Documents.rewrite(document, LinkTargetMap()) == document

    def test_leaves_an_unmapped_page(self) -> None:
        """A resolved page without a mapping is untouched."""
        document = "[Child](Nested/Child.md)"
        assert (
            Documents.rewrite(
                document,
                LinkTargetMap(pages={Slug("Target"): Slug("Renamed")}),
            )
            == document
        )

    def test_leaves_raw_html_and_reports_it(self) -> None:
        """Raw HTML is reported as unmanaged and left unchanged."""
        targets = LinkTargetMap(pages={Slug("Target"): Slug("Renamed")})
        document = '<a href="Target.md">Target</a>'
        result = Documents.rewriter(targets).rewrite(
            Slug("Source"),
            Slug("Source"),
            document,
        )
        assert result.document == document
        assert len(result.unmanaged) == 1
        assert not result.unmanaged[0].is_managed


class TestTargetMap:
    """The target map exposes typed lookups."""

    def test_returns_none_for_a_missing_mapping(self) -> None:
        """Unmapped values return none."""
        targets = LinkTargetMap()
        assert targets.page(Slug("Target")) is None
        assert targets.asset(VaultPath("pic.png")) is None
        assert targets.directory(VaultPath("Projects")) is None
