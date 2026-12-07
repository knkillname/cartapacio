# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Golden test for rewriting every supported link in the links fixture."""

import pathlib

import pytest

from cartapacio.domain.link_resolver import VaultIndex
from cartapacio.domain.link_rewriter import LinkRewriter, LinkTargetMap
from cartapacio.domain.slug import Slug, VaultPath
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.integration

GOLDEN = pathlib.Path(__file__).resolve().parents[1] / "fixtures" / "golden" / "source_links_rewritten.md"


class TestSourceLinksGolden:
    """The rewriter matches the checked-in rewritten document."""

    def test_matches_the_golden_file(self) -> None:
        """Mapped pages and assets change; HTML and broken links do not."""
        vault = FixtureVaults.path("links")
        document = (vault / "Source.md").read_text(encoding="utf-8")
        tree = FileSystemPageRepository(vault).scan()
        rewriter = LinkRewriter(
            SourceSpanLinkScanner(),
            VaultIndex(tree),
            LinkTargetMap(
                pages={Slug("Target"): Slug("Renamed")},
                assets={VaultPath("assets/pic.png"): VaultPath("assets/new.png")},
            ),
        )
        result = rewriter.rewrite(Slug("Source"), Slug("Source"), document)
        assert result.document == GOLDEN.read_text(encoding="utf-8")
        assert len(result.changes) == 5
        assert len(result.unmanaged) == 2
