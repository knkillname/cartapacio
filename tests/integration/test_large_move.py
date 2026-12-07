# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for rewrite progress and unmanaged-link details."""

import pytest

from cartapacio.application.vault import RenameSection
from cartapacio.domain.pages.slug import PageName, VaultPath
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class TestRewriteProgress:
    """Progress callbacks and unmanaged details describe the rewrite."""

    def test_progress_reaches_every_page(
        self,
        vault: VaultBuilder,
    ) -> None:
        """The callback advances once per page and ends at the total."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Projects/Design/Notes")
        vault.add_page("Home")
        service = RenameSection(
            FileSystemPageRepository(vault.root),
            SourceSpanLinkScanner(),
        )
        seen: list[tuple[int, int]] = []
        summary = service.execute(
            VaultPath("Projects"),
            PageName("Renamed"),
            progress=lambda done, total: seen.append((done, total)),
        )
        assert seen
        assert seen == sorted(seen)
        assert seen[-1] == (3, 3)
        assert summary.pages_moved == 2

    def test_unmanaged_details_match_preview_and_execute(
        self,
        vault: VaultBuilder,
    ) -> None:
        """Raw HTML links are reported by both paths."""
        vault.add_page("Projects/Roadmap")
        vault.add_page(
            "Home",
            body='<a href="Projects/Roadmap.md">Raw</a>',
        )
        service = RenameSection(
            FileSystemPageRepository(vault.root),
            SourceSpanLinkScanner(),
        )
        preview = service.preview(VaultPath("Projects"), PageName("Renamed"))
        summary = service.execute(VaultPath("Projects"), PageName("Renamed"))
        assert preview.unmanaged_links == 1
        assert preview.unmanaged_details == summary.unmanaged_details
        assert summary.unmanaged_details == ("Home: Projects/Roadmap.md",)

    def test_no_unmanaged_details_for_managed_links(
        self,
        vault: VaultBuilder,
    ) -> None:
        """Managed links produce an empty detail list."""
        vault.add_page("Projects/Roadmap")
        vault.add_page("Home", body="[Roadmap](Projects/Roadmap.md)")
        service = RenameSection(
            FileSystemPageRepository(vault.root),
            SourceSpanLinkScanner(),
        )
        summary = service.execute(VaultPath("Projects"), PageName("Renamed"))
        assert summary.unmanaged_links == 0
        assert summary.unmanaged_details == ()
