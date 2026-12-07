# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for page identity value objects."""

import pathlib

import pytest

from cartapacio.domain.pages.slug import PageName, Slug, VaultPath

pytestmark = pytest.mark.domain


class TestPageName:
    """Page names accept Unicode identifiers and reject ambiguous text."""

    @pytest.mark.parametrize(
        "text",
        ["Roadmap", "2026_notes", "diseño", "a_b", "class"],
    )
    def test_accepts_valid_names(self, text: str) -> None:
        """Valid page names keep their canonical text."""
        assert str(PageName(text)) == text

    @pytest.mark.parametrize(
        "text",
        ["My Page", "my-page", "my.page", "", "..", "a/b"],
    )
    def test_rejects_invalid_names(self, text: str) -> None:
        """Spaces, separators, punctuation, and empty names are rejected."""
        with pytest.raises(ValueError, match="page name"):
            PageName(text)

    def test_rejects_decomposed_text(self) -> None:
        """A decomposed accent is rejected instead of normalized silently."""
        with pytest.raises(ValueError, match="NFC"):
            PageName("e\u0301")

    def test_collision_key_case_folds(self) -> None:
        """Names differing only in case share a collision key."""
        assert PageName("Roadmap").collision_key == PageName("roadmap").collision_key
        assert PageName("Roadmap").collision_key != PageName("Notes").collision_key


class TestSlug:
    """Slugs compose page names and expose their relationships."""

    def test_accepts_a_nested_slug(self) -> None:
        """A nested slug keeps its full text and leaf name."""
        slug = Slug("Projects/Design/Notes")
        assert str(slug) == "Projects/Design/Notes"
        assert slug.leaf == PageName("Notes")
        assert slug.display_name == PageName("Notes")

    def test_finds_the_parent(self) -> None:
        """A nested slug has a parent while a top-level slug does not."""
        assert Slug("Projects/Design/Notes").parent == Slug("Projects/Design")
        assert Slug("Notes").parent is None

    def test_adds_a_child(self) -> None:
        """A child slug appends its page name."""
        assert Slug("Projects").child(PageName("Roadmap")) == Slug("Projects/Roadmap")

    def test_reads_a_page_path(self) -> None:
        """A page file path becomes a slug without its extension."""
        assert Slug.from_page_path("Projects/Notes.md") == Slug("Projects/Notes")

    def test_rejects_a_page_path_without_extension(self) -> None:
        """A page path must end with .md."""
        with pytest.raises(ValueError, match=r"\.md"):
            Slug.from_page_path("Projects/Notes")

    @pytest.mark.parametrize(
        "text",
        [
            "",
            "/Notes",
            "Projects/",
            "Projects//Notes",
            "Projects/./Notes",
            "Projects/../Notes",
            "Projects/Notes.md",
        ],
    )
    def test_rejects_invalid_slugs(self, text: str) -> None:
        """Empty segments, dot segments, slashes, and extensions are rejected."""
        with pytest.raises(ValueError, match="slug"):
            Slug(text)

    def test_collision_key_case_folds(self) -> None:
        """Slugs differing only in case share a collision key."""
        assert Slug("Projects/Notes").collision_key == Slug("projects/notes").collision_key
        assert Slug("Projects/Notes").collision_key != Slug("Projects/Roadmap").collision_key


class TestVaultPath:
    """Vault paths stay relative, safe, and independently testable."""

    def test_represents_the_root(self) -> None:
        """The vault root is a path with no parent."""
        root = VaultPath(".")
        assert root.is_root
        assert root.as_posix() == "."
        assert str(root) == "."
        assert root.parent is None
        assert VaultPath.root() == root

    def test_accepts_a_relative_path(self) -> None:
        """A nested attachment path exposes parent and child helpers."""
        path = VaultPath("w/diagram.png")
        assert not path.is_root
        assert path.as_posix() == "w/diagram.png"
        assert path.parent == VaultPath("w")
        assert VaultPath("w").parent == VaultPath(".")
        assert VaultPath("w").child("Child.md") == VaultPath("w/Child.md")

    def test_accepts_a_pure_path(self) -> None:
        """Callers can construct a vault path from a pure path."""
        pure = pathlib.PurePosixPath("w/diagram.png")
        assert VaultPath(pure) == VaultPath("w/diagram.png")

    def test_builds_from_a_slug(self) -> None:
        """A slug maps to its Markdown file path."""
        assert VaultPath.from_slug(Slug("Projects/Notes")) == VaultPath("Projects/Notes.md")

    @pytest.mark.parametrize(
        "text",
        ["", "/etc/passwd", "../outside", "w/../outside"],
    )
    def test_rejects_unsafe_paths(self, text: str) -> None:
        """Empty, absolute, and escaping paths are rejected."""
        with pytest.raises(ValueError, match="vault path"):
            VaultPath(text)

    def test_rejects_an_empty_child(self) -> None:
        """A child name must not be empty."""
        with pytest.raises(ValueError, match="child name"):
            VaultPath("w").child("")

    def test_rejects_an_escaping_child(self) -> None:
        """A child cannot climb out of its parent path."""
        with pytest.raises(ValueError, match="must not contain"):
            VaultPath("w").child("../outside")

    def test_collision_key_case_folds(self) -> None:
        """Vault paths differing only in case share a collision key."""
        assert VaultPath("W/Diagram.PNG").collision_key == VaultPath("w/diagram.png").collision_key
