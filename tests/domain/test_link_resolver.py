# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for resolving Markdown destinations."""

import datetime

import pytest

from cartapacio.domain.links.resolver import (
    LinkProblem,
    LinkResolver,
    LinkTarget,
    LinkTargetKind,
    VaultIndex,
)
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.domain.vaults.tree import (
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)

pytestmark = pytest.mark.domain

CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


class Trees:
    """Build a deterministic tree for resolver tests."""

    @classmethod
    def entry(cls, slug: str) -> VaultPageEntry:
        """Return a page entry."""
        return VaultPageEntry(page=Page.create(Slug(slug), CREATED))

    @classmethod
    def tree(cls) -> VaultTree:
        """Return a tree with pages, a nested section, and one asset."""
        design = VaultSection(
            name="Design",
            path=VaultPath("Projects/Design"),
            pages=(cls.entry("Projects/Design/Notes"),),
        )
        projects = VaultSection(
            name="Projects",
            path=VaultPath("Projects"),
            sections=(design,),
            pages=(cls.entry("Projects/Roadmap"),),
        )
        nested = VaultSection(
            name="Nested",
            path=VaultPath("Nested"),
            pages=(cls.entry("Nested/Child"),),
        )
        namespace_section = VaultSection(
            name="Part",
            path=VaultPath("w/Part"),
            pages=(cls.entry("w/Part/Child"),),
        )
        namespace = VaultPageEntry(
            page=Page.create(Slug("w"), CREATED),
            has_namespace=True,
            sections=(namespace_section,),
            pages=(cls.entry("w/Child"),),
            assets=(VaultAsset(path=VaultPath("w/logo.png")),),
        )
        root = VaultSection(
            name="root",
            path=VaultPath.root(),
            sections=(nested, projects),
            pages=(cls.entry("Target"), namespace),
            assets=(VaultAsset(path=VaultPath("assets/pic.png")),),
        )
        return VaultTree(root=root)

    @classmethod
    def resolver(cls) -> LinkResolver:
        """Return a resolver over the test tree."""
        return LinkResolver(VaultIndex(cls.tree()))


class TestInternalTargets:
    """Internal destinations classify against the vault index."""

    def test_resolves_a_relative_page(self) -> None:
        """A parent-relative link resolves from the source directory."""
        target = Trees.resolver().resolve(Slug("Nested/Child"), "../Target.md")
        assert target.kind is LinkTargetKind.PAGE
        assert target.slug == Slug("Target")
        assert target.vault_path == VaultPath("Target.md")

    def test_resolves_a_root_page(self) -> None:
        """A leading slash resolves from the vault root."""
        target = Trees.resolver().resolve(Slug("Nested/Child"), "/Target.md")
        assert target.kind is LinkTargetKind.PAGE
        assert target.slug == Slug("Target")

    def test_resolves_a_nested_relative_page(self) -> None:
        """A parent segment moves from Design to Projects."""
        target = Trees.resolver().resolve(
            Slug("Projects/Design/Notes"),
            "../Roadmap.md",
        )
        assert target.slug == Slug("Projects/Roadmap")

    def test_resolves_an_extensionless_page(self) -> None:
        """A page slug without .md is accepted."""
        target = Trees.resolver().resolve(Slug("Target"), "Nested/Child")
        assert target.kind is LinkTargetKind.PAGE
        assert target.slug == Slug("Nested/Child")

    def test_resolves_an_asset(self) -> None:
        """A non-Markdown file resolves as an asset."""
        target = Trees.resolver().resolve(Slug("Target"), "assets/pic.png")
        assert target.kind is LinkTargetKind.ASSET
        assert target.vault_path == VaultPath("assets/pic.png")

    def test_resolves_a_directory(self) -> None:
        """A trailing slash resolves a directory."""
        target = Trees.resolver().resolve(Slug("Target"), "Projects/")
        assert target.kind is LinkTargetKind.DIRECTORY
        assert target.vault_path == VaultPath("Projects")

    def test_resolves_a_directory_without_a_slash(self) -> None:
        """A path with no page or asset falls back to a directory."""
        target = Trees.resolver().resolve(Slug("Target"), "Projects")
        assert target.kind is LinkTargetKind.DIRECTORY

    def test_resolves_a_page_namespace_directory(self) -> None:
        """A page namespace is a directory when addressed with a slash."""
        target = Trees.resolver().resolve(Slug("Target"), "w/")
        assert target.kind is LinkTargetKind.DIRECTORY
        assert target.vault_path == VaultPath("w")

    def test_indexes_namespace_descendants(self) -> None:
        """Pages and assets inside a namespace are resolvable."""
        resolver = Trees.resolver()
        assert resolver.resolve(Slug("Target"), "w/Child.md").slug == Slug("w/Child")
        assert resolver.resolve(Slug("Target"), "w/Part/Child.md").slug == Slug("w/Part/Child")
        asset = resolver.resolve(Slug("Target"), "w/logo.png")
        assert asset.kind is LinkTargetKind.ASSET

    def test_reports_a_missing_directory(self) -> None:
        """A trailing slash on a missing directory is broken."""
        target = Trees.resolver().resolve(Slug("Target"), "Projects/Missing/")
        assert target.problem is LinkProblem.MISSING

    def test_reports_a_missing_target(self) -> None:
        """A destination with no matching node is broken."""
        target = Trees.resolver().resolve(Slug("Target"), "Missing.md")
        assert target.kind is LinkTargetKind.BROKEN
        assert target.problem is LinkProblem.MISSING

    def test_reports_an_empty_destination(self) -> None:
        """An empty destination cannot resolve."""
        target = Trees.resolver().resolve(Slug("Target"), "")
        assert target.problem is LinkProblem.EMPTY

    def test_reports_a_query_only_destination_as_empty(self) -> None:
        """An empty path with an empty suffix is broken."""
        target = Trees.resolver().resolve(Slug("Target"), "?")
        assert target.problem is LinkProblem.EMPTY

    def test_resolves_a_fragment_only_link_to_the_source(self) -> None:
        """A fragment-only link points at the source page."""
        target = Trees.resolver().resolve(Slug("Target"), "#section")
        assert target.kind is LinkTargetKind.PAGE
        assert target.slug == Slug("Target")
        assert target.fragment == "section"

    def test_preserves_a_fragment(self) -> None:
        """A fragment stays separate from the classified path."""
        target = Trees.resolver().resolve(Slug("Target"), "Target.md#section")
        assert target.fragment == "section"

    def test_preserves_a_query(self) -> None:
        """A query suffix stays separate from the classified path."""
        target = Trees.resolver().resolve(Slug("Target"), "Target.md?mode=print")
        assert target.query == "mode=print"

    def test_decodes_a_percent_encoded_path(self) -> None:
        """Percent-encoded slashes decode before lookup."""
        target = Trees.resolver().resolve(Slug("Target"), "Nested%2FChild.md")
        assert target.slug == Slug("Nested/Child")

    def test_rejects_an_escape(self) -> None:
        """A path that climbs above the root is broken."""
        target = Trees.resolver().resolve(Slug("Target"), "../Outside.md")
        assert target.kind is LinkTargetKind.BROKEN
        assert target.problem is LinkProblem.ESCAPES_VAULT

    def test_rejects_an_encoded_escape(self) -> None:
        """Percent-decoding cannot bypass escape rejection."""
        target = Trees.resolver().resolve(Slug("Target"), "..%2FOutside.md")
        assert target.problem is LinkProblem.ESCAPES_VAULT


class TestExternalTargets:
    """URL schemes and protocol-relative paths stay external."""

    @pytest.mark.parametrize(
        "destination",
        [
            "https://example.com",
            "http://example.com",
            "mailto:user@example.com",
            "data:text/plain,hello",
            "//example.com/path",
        ],
    )
    def test_marks_external_destinations(self, destination: str) -> None:
        """Every scheme and protocol-relative form is external."""
        target = Trees.resolver().resolve(Slug("Target"), destination)
        assert target.kind is LinkTargetKind.EXTERNAL
        assert target.vault_path is None


class TestLinkTarget:
    """The target value object validates and describes its state."""

    def test_rejects_a_broken_target_without_a_problem(self) -> None:
        """A broken target needs a reason."""
        with pytest.raises(ValueError, match="problem"):
            LinkTarget(kind=LinkTargetKind.BROKEN, destination="Missing.md")

    def test_rejects_a_problem_on_a_non_broken_target(self) -> None:
        """Only broken targets carry a problem."""
        with pytest.raises(ValueError, match="problem"):
            LinkTarget(
                kind=LinkTargetKind.EXTERNAL,
                destination="https://example.com",
                problem=LinkProblem.MISSING,
            )

    def test_rejects_a_page_target_without_a_slug(self) -> None:
        """A page target must expose its slug."""
        with pytest.raises(ValueError, match="slug"):
            LinkTarget(
                kind=LinkTargetKind.PAGE,
                destination="Target.md",
                vault_path=VaultPath("Target.md"),
            )

    def test_rejects_an_internal_target_without_a_path(self) -> None:
        """An internal target must expose its vault path."""
        with pytest.raises(ValueError, match="vault path"):
            LinkTarget(kind=LinkTargetKind.ASSET, destination="pic.png")

    def test_describes_each_target_kind(self) -> None:
        """Diagnostics use stable descriptions."""
        resolver = Trees.resolver()
        assert resolver.resolve(Slug("Target"), "Target.md").description == "page Target"
        assert resolver.resolve(Slug("Target"), "assets/pic.png").description == "asset assets/pic.png"
        assert resolver.resolve(Slug("Target"), "Projects/").description == "directory Projects"
        assert resolver.resolve(Slug("Target"), "https://example.com").description == "external"
        assert resolver.resolve(Slug("Target"), "Missing.md").description == "broken missing"
