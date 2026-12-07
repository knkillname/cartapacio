# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for scanning a Wiki Folder into a vault tree."""

from pathlib import Path

import pytest

from cartapacio.domain.page_header import HeaderProblem
from cartapacio.domain.page_predicate import PathProblem
from cartapacio.domain.page_repository import VaultError
from cartapacio.domain.vault_tree import (
    ScanProblem,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from tests.support.vault import FixtureVaults, VaultBuilder

pytestmark = pytest.mark.integration


class TreeQuery:
    """Find nodes in a scanned tree by name."""

    @staticmethod
    def page(node: VaultSection | VaultPageEntry, name: str) -> VaultPageEntry:
        """Return the named child page."""
        return next(page for page in node.pages if page.name == name)

    @staticmethod
    def section(node: VaultSection | VaultPageEntry, name: str) -> VaultSection:
        """Return the named child section."""
        return next(section for section in node.sections if section.name == name)


class TestBasicFixtureScan:
    """The checked-in basic fixture scans into the expected tree."""

    @pytest.fixture(name="tree")
    def tree_fixture(self) -> VaultTree:
        """Scan the checked-in basic fixture."""
        return FileSystemPageRepository(FixtureVaults.path("basic")).scan()

    def test_sections_and_pages(self, tree: VaultTree) -> None:
        """Sections precede pages and namespaces pair with their page."""
        assert [section.name for section in tree.root.sections] == ["Projects"]
        assert {page.name for page in tree.root.pages} == {
            "2026_notes",
            "diseño",
            "Home",
            "newer",
            "w",
        }
        projects = TreeQuery.section(tree.root, "Projects")
        assert [section.name for section in projects.sections] == ["Design"]
        assert [page.name for page in projects.pages] == ["Roadmap", "roadmap"]
        design = TreeQuery.section(projects, "Design")
        assert [page.name for page in design.pages] == ["Notes"]

    def test_page_namespace_and_asset(self, tree: VaultTree) -> None:
        """The w page has a child page, an asset, and a namespace."""
        w = TreeQuery.page(tree.root, "w")
        assert [page.name for page in w.pages] == ["Child"]
        assert [asset.name for asset in w.assets] == ["diagram.png"]
        assert w.has_namespace

    def test_page_without_a_namespace(self, tree: VaultTree) -> None:
        """A page with no sibling directory does not claim a namespace."""
        assert not TreeQuery.page(tree.root, "Home").has_namespace

    def test_traversal_reaches_every_page_once(self, tree: VaultTree) -> None:
        """Traversal includes namespace and nested section pages."""
        slugs = [entry.page.slug.text for entry in tree.iter_pages()]
        assert len(slugs) == len(set(slugs))
        assert "w/Child" in slugs
        assert "Projects/Design/Notes" in slugs

    def test_unsupported_page_is_retained(self, tree: VaultTree) -> None:
        """A newer schema page stays in the tree and reports unsupported."""
        newer = TreeQuery.page(tree.root, "newer")
        assert not newer.page.is_supported

    def test_ignored_report(self, tree: VaultTree) -> None:
        """Every invalid fixture file is reported with its typed reason."""
        problems = {ignored.path.as_posix(): ignored.problem for ignored in tree.ignored}
        assert problems == {
            "My Page.md": PathProblem.INVALID_SLUG,
            "malformed.md": HeaderProblem.MALFORMED_HEADER,
            "missing-header.md": PathProblem.INVALID_SLUG,
            "missingheader.md": HeaderProblem.MISSING_HEADER,
        }

    def test_collision_report(self, tree: VaultTree) -> None:
        """Roadmap and roadmap are both retained and reported."""
        assert len(tree.collisions) == 1
        assert [slug.text for slug in tree.collisions[0].slugs] == [
            "Projects/Roadmap",
            "Projects/roadmap",
        ]


class TestScanRules:
    """The scan skips hidden entries, symlinks, and reports unreadable files."""

    def test_skips_hidden_entries_and_symlinks(self, vault: VaultBuilder) -> None:
        """Hidden names and links never enter the tree or ignored report."""
        vault.add_page("Visible")
        vault.add_raw(".draft.md", "# Hidden")
        vault.add_section(".git")
        (vault.root / "link.md").symlink_to(vault.root / "Visible.md")
        (vault.root / "linkdir").symlink_to(vault.root)
        tree = FileSystemPageRepository(vault.root).scan()
        assert [page.name for page in tree.root.pages] == ["Visible"]
        assert [section.name for section in tree.root.sections] == []
        assert tree.ignored == ()

    def test_reports_non_utf8_markdown(self, vault: VaultBuilder) -> None:
        """A byte sequence that is not UTF-8 becomes an ignored file."""
        (vault.root / "bad.md").write_bytes(b"\xff\xfe")
        tree = FileSystemPageRepository(vault.root).scan()
        assert tree.ignored[0].path.as_posix() == "bad.md"
        assert tree.ignored[0].problem is ScanProblem.INVALID_ENCODING

    def test_ignored_sibling_makes_a_section(self, vault: VaultBuilder) -> None:
        """A directory pairs only with a sibling that classifies as a page."""
        vault.add_raw("broken.md", "# Broken\n")
        vault.add_section("broken")
        vault.add_page("broken/Child")
        tree = FileSystemPageRepository(vault.root).scan()
        section = TreeQuery.section(tree.root, "broken")
        assert [page.name for page in section.pages] == ["Child"]
        assert tree.root.pages == ()
        assert tree.ignored[0].path.as_posix() == "broken.md"
        assert tree.ignored[0].problem is HeaderProblem.MISSING_HEADER

    def test_empty_directory_is_a_section(self, vault: VaultBuilder) -> None:
        """An empty directory is still a section."""
        vault.add_section("Empty")
        tree = FileSystemPageRepository(vault.root).scan()
        empty = TreeQuery.section(tree.root, "Empty")
        assert empty.pages == ()
        assert empty.sections == ()
        assert empty.assets == ()

    def test_traversal_reaches_namespace_sections(self, vault: VaultBuilder) -> None:
        """A section inside a page namespace is traversed."""
        vault.add_page("w")
        vault.add_page("w/Sub/Child")
        slugs = [entry.page.slug.text for entry in FileSystemPageRepository(vault.root).scan().iter_pages()]
        assert slugs == ["w", "w/Sub/Child"]

    def test_asset_in_a_section(self, vault: VaultBuilder) -> None:
        """A non-Markdown file belongs to its containing section."""
        vault.add_section("Assets")
        (vault.root / "Assets" / "photo.jpg").write_bytes(b"jpeg")
        tree = FileSystemPageRepository(vault.root).scan()
        assets = TreeQuery.section(tree.root, "Assets").assets
        assert [asset.name for asset in assets] == ["photo.jpg"]

    def test_rejects_a_missing_vault(self, vault: VaultBuilder) -> None:
        """A missing root is a repository error."""
        with pytest.raises(VaultError):
            FileSystemPageRepository(vault.root / "missing")

    def test_rejects_a_file_as_vault(self, vault: VaultBuilder) -> None:
        """A regular file cannot be a vault root."""
        path = vault.add_raw("not-a-directory.md", "# Not a vault")
        with pytest.raises(VaultError):
            FileSystemPageRepository(path)

    def test_filesystem_enumeration_order_does_not_matter(
        self,
        vault: VaultBuilder,
    ) -> None:
        """Pages are ordered even when names are created in reverse order."""
        for name in ("Zulu", "Alpha", "Mike"):
            vault.add_page(name)
        tree = FileSystemPageRepository(vault.root).scan()
        assert [page.name for page in tree.root.pages] == ["Alpha", "Mike", "Zulu"]

    def test_oserrors_are_reported(self, vault: VaultBuilder, monkeypatch: pytest.MonkeyPatch) -> None:
        """An unreadable Markdown file is reported instead of aborting the scan."""
        vault.add_page("Readable")
        original = Path.read_bytes

        def fail(self: Path) -> bytes:
            if self.name == "Readable.md":
                raise OSError
            return original(self)

        monkeypatch.setattr(Path, "read_bytes", fail)
        tree = FileSystemPageRepository(vault.root).scan()
        assert tree.root.pages == ()
        assert tree.ignored[0].problem is ScanProblem.UNREADABLE
