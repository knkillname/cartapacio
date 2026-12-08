# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for aliases and redirect navigation."""

import datetime

import pytest

from cartapacio.domain.links.graph import LinkGraph
from cartapacio.domain.links.navigation import (
    MAX_REDIRECTS,
    NavigationIndex,
    RedirectProblem,
)
from cartapacio.domain.links.resolver import (
    LinkResolver,
    LinkTargetKind,
    VaultIndex,
)
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.domain.vaults.order import VaultOrdering
from cartapacio.domain.vaults.tree import (
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)

pytestmark = pytest.mark.domain

CREATED = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


def page(slug: str, *extra: str, body: str = "") -> Page:
    """Return a supported page with optional front-matter lines and body."""
    lines = [
        "---",
        "content-type: text/vnd.cartapacio.page+markdown",
        "schema-version: 1",
        'created: "2026-01-01T00:00:00Z"',
        *extra,
        "---",
        "",
        f"# {VaultPath(slug).path.name}",
        "",
    ]
    if body:
        lines.extend([body, ""])
    return Page.from_document(f"{slug}.md", "\n".join(lines))


def entry(slug: str, *extra: str, body: str = "") -> VaultPageEntry:
    """Return a page entry with optional metadata and body."""
    return VaultPageEntry(page=page(slug, *extra, body=body))


def tree(*entries: VaultPageEntry, sections: tuple[VaultSection, ...] = ()) -> VaultTree:
    """Return a root section holding the supplied pages in vault order."""
    pages = tuple(sorted(entries, key=lambda item: VaultOrdering.key(item.name)))
    return VaultTree(root=VaultSection(name="root", path=VaultPath.root(), pages=pages, sections=sections))


def resolver(*entries: VaultPageEntry) -> LinkResolver:
    """Return a resolver over a root-only vault."""
    return LinkResolver(VaultIndex(tree(*entries)))


class TestAliasResolution:
    """Aliases resolve after real pages, assets, and directories."""

    def test_resolves_an_alias_with_extension(self) -> None:
        """A link to an alias file name reaches its owner."""
        target = resolver(entry("Target", "aliases: [Start]")).resolve(
            Slug("Source"),
            "Start.md",
        )
        assert target.kind is LinkTargetKind.PAGE
        assert target.slug == Slug("Target")

    def test_ignores_case(self) -> None:
        """Alias matching folds case."""
        target = resolver(entry("Target", "aliases: [Start]")).resolve(
            Slug("Source"),
            "sTaRt",
        )
        assert target.slug == Slug("Target")

    def test_matches_a_leaf_alias_from_a_section(self) -> None:
        """A global alias matches a link written inside a section."""
        section = VaultSection(
            name="Guides",
            path=VaultPath("Guides"),
            pages=(entry("Guides/Source"),),
        )
        nodes = tree(entry("Target", "aliases: [Start]"), sections=(section,))
        target = LinkResolver(VaultIndex(nodes)).resolve(
            Slug("Guides/Source"),
            "Start.md",
        )
        assert target.slug == Slug("Target")

    def test_matches_a_path_alias(self) -> None:
        """An alias may include its own section path."""
        nodes = tree(entry("Target", "aliases: [Guides/Start]"))
        target = LinkResolver(VaultIndex(nodes)).resolve(Slug("Source"), "guides/start.md")
        assert target.slug == Slug("Target")

    def test_real_pages_win(self) -> None:
        """A real page is preferred over an alias with the same name."""
        target = resolver(
            entry("Start"),
            entry("Target", "aliases: [Start]"),
        ).resolve(Slug("Source"), "Start.md")
        assert target.slug == Slug("Start")

    def test_ignores_an_uppercase_extension(self) -> None:
        """The optional `.md` suffix is matched case-insensitively."""
        target = resolver(entry("Target", "aliases: [Start]")).resolve(
            Slug("Source"),
            "Start.MD",
        )
        assert target.slug == Slug("Target")

    def test_preserves_fragment(self) -> None:
        """An alias link keeps its fragment."""
        target = resolver(entry("Target", "aliases: [Start]")).resolve(
            Slug("Source"),
            "Start.md#part",
        )
        assert target.fragment == "part"
        assert target.slug == Slug("Target")

    def test_normalizes_repeated_whitespace(self) -> None:
        """Alias keys collapse internal whitespace."""
        target = resolver(entry("Target", "aliases: ['Start  Here']")).resolve(
            Slug("Source"),
            "Start Here.md",
        )
        assert target.slug == Slug("Target")

    def test_unknown_alias_stays_broken(self) -> None:
        """A destination with no matching alias is still broken."""
        target = resolver(entry("Target", "aliases: [Start]")).resolve(
            Slug("Source"),
            "Missing.md",
        )
        assert target.kind is LinkTargetKind.BROKEN


class TestAliasCollisions:
    """Duplicate aliases are deterministic and reported."""

    def test_first_slug_wins(self) -> None:
        """The alphabetically first page owns a duplicated alias."""
        index = VaultIndex(
            tree(
                entry("Beta", "aliases: [Start]"),
                entry("Alpha", "aliases: [start]"),
            ),
        )
        assert index.alias_for("Start.md") == Slug("Alpha")

    def test_collision_lists_every_claim(self) -> None:
        """A collision names both pages in stable order."""
        index = VaultIndex(
            tree(
                entry("Beta", "aliases: [Start]"),
                entry("Alpha", "aliases: [start]"),
            ),
        )
        collisions = index.alias_collisions
        assert len(collisions) == 1
        assert collisions[0].alias == "start"
        assert collisions[0].slugs == (Slug("Alpha"), Slug("Beta"))

    def test_repeated_builds_are_stable(self) -> None:
        """The same vault produces the same collision order."""
        nodes = tree(
            entry("Beta", "aliases: [Start]"),
            entry("Alpha", "aliases: [start]"),
        )
        first = VaultIndex(nodes).alias_collisions
        second = VaultIndex(nodes).alias_collisions
        assert first == second


class TestLinkGraphAliases:
    """The link graph follows aliases like the resolver does."""

    def test_alias_link_creates_a_backlink(self) -> None:
        """A link to an alias belongs to the alias owner."""
        source = entry("Source", body="See [Start](Start.md).")
        target = entry("Target", "aliases: [Start]")
        graph = LinkGraph(tree(source, target))
        entries = graph.backlinks(Slug("Target"))
        assert [backlink.source for backlink in entries] == [Slug("Source")]
        assert graph.wanted_pages() == ()


class TestRedirectFollowing:
    """Redirect chains resolve to a final page."""

    def test_follows_one_redirect(self) -> None:
        """A redirect page points at its canonical page."""
        navigation = NavigationIndex(
            tree(entry("Old", "redirect: New.md"), entry("New")),
        )
        record = navigation.redirect_for(Slug("Old"))
        assert record is not None
        assert record.target == Slug("New")
        assert record.problem is None
        assert record.chain == (Slug("Old"), Slug("New"))

    def test_follows_a_chain(self) -> None:
        """Multiple redirects collapse to the last page."""
        navigation = NavigationIndex(
            tree(
                entry("Old", "redirect: Middle.md"),
                entry("Middle", "redirect: New.md"),
                entry("New"),
            ),
        )
        record = navigation.redirect_for(Slug("Old"))
        assert record is not None
        assert record.target == Slug("New")

    def test_follows_a_redirect_to_an_alias(self) -> None:
        """Redirects use the same alias rules as links."""
        navigation = NavigationIndex(
            tree(entry("Old", "redirect: Start.md"), entry("New", "aliases: [Start]")),
        )
        record = navigation.redirect_for(Slug("Old"))
        assert record is not None
        assert record.target == Slug("New")

    def test_pages_without_redirect_are_absent(self) -> None:
        """A normal page has no redirect record."""
        navigation = NavigationIndex(tree(entry("Plain")))
        assert navigation.redirect_for(Slug("Plain")) is None


class TestRedirectProblems:
    """Broken redirects stop with a typed problem."""

    def test_missing_target(self) -> None:
        """A missing target is reported."""
        record = NavigationIndex(tree(entry("Old", "redirect: Gone.md"))).redirect_for(Slug("Old"))
        assert record is not None
        assert record.problem is RedirectProblem.MISSING

    def test_external_target(self) -> None:
        """An external target is refused."""
        record = NavigationIndex(
            tree(entry("Old", "redirect: https://example.com")),
        ).redirect_for(Slug("Old"))
        assert record is not None
        assert record.problem is RedirectProblem.EXTERNAL

    def test_asset_target(self) -> None:
        """An asset is not a page."""
        section = VaultSection(
            name="root",
            path=VaultPath.root(),
            pages=(entry("Old", "redirect: pic.png"),),
            assets=(VaultAsset(path=VaultPath("pic.png")),),
        )
        record = NavigationIndex(VaultTree(root=section)).redirect_for(Slug("Old"))
        assert record is not None
        assert record.problem is RedirectProblem.NOT_A_PAGE

    def test_cycle(self) -> None:
        """A cycle names every visited page."""
        navigation = NavigationIndex(
            tree(entry("A", "redirect: B.md"), entry("B", "redirect: A.md")),
        )
        record = navigation.redirect_for(Slug("A"))
        assert record is not None
        assert record.problem is RedirectProblem.CYCLE
        assert record.chain == (Slug("A"), Slug("B"), Slug("A"))

    def test_self_redirect_is_a_cycle(self) -> None:
        """A page redirecting to itself is a cycle."""
        record = NavigationIndex(tree(entry("A", "redirect: A.md"))).redirect_for(Slug("A"))
        assert record is not None
        assert record.problem is RedirectProblem.CYCLE

    def test_chain_limit(self) -> None:
        """A chain longer than the limit stops deterministically."""
        entries = [entry(f"Page{index:02d}", f"redirect: Page{index + 1:02d}.md") for index in range(MAX_REDIRECTS + 1)]
        entries.append(entry(f"Page{MAX_REDIRECTS + 1:02d}"))
        record = NavigationIndex(tree(*entries)).redirect_for(Slug("Page00"))
        assert record is not None
        assert record.problem is RedirectProblem.TOO_LONG

    def test_problems_are_sorted(self) -> None:
        """Redirect problem output is stable."""
        navigation = NavigationIndex(
            tree(entry("B", "redirect: Gone.md"), entry("A", "redirect: Missing.md")),
        )
        assert [record.source.text for record in navigation.redirect_problems()] == [
            "A",
            "B",
        ]


class TestWarnings:
    """Page Information can show alias and redirect problems."""

    def test_alias_collision_warning(self) -> None:
        """Both claimants receive a warning naming the other page."""
        navigation = NavigationIndex(
            tree(
                entry("Alpha", "aliases: [Start]"),
                entry("Beta", "aliases: [Start]"),
            ),
        )
        assert "Beta" in navigation.warnings_for(Slug("Alpha"))[0]
        assert "Alpha" in navigation.warnings_for(Slug("Beta"))[0]

    def test_redirect_warning(self) -> None:
        """A broken redirect warns on its own page."""
        navigation = NavigationIndex(tree(entry("Old", "redirect: Gone.md")))
        warnings = navigation.warnings_for(Slug("Old"))
        assert warnings == ("Redirect target 'Gone.md' does not exist",)

    def test_healthy_page_has_no_warnings(self) -> None:
        """A normal page has no navigation diagnostics."""
        navigation = NavigationIndex(
            tree(entry("Old", "redirect: New.md"), entry("New", "aliases: [Start]")),
        )
        assert navigation.warnings_for(Slug("New")) == ()


class TestUpdates:
    """Saving a page refreshes aliases and redirects without a rescan."""

    def test_updated_aliases_replace_old_ones(self) -> None:
        """An edited alias is used and the old alias stops resolving."""
        navigation = NavigationIndex(tree(entry("Target", "aliases: [Start]"), entry("Source")))
        navigation.update_page(page("Target", "aliases: [Home]"))
        assert navigation.alias_target("Home") == Slug("Target")
        assert navigation.alias_target("Start") is None

    def test_updated_redirect_changes_the_target(self) -> None:
        """An edited redirect resolves to the new page."""
        navigation = NavigationIndex(
            tree(entry("Old", "redirect: A.md"), entry("A"), entry("B")),
        )
        navigation.update_page(page("Old", "redirect: B.md"))
        record = navigation.redirect_for(Slug("Old"))
        assert record is not None
        assert record.target == Slug("B")

    def test_updated_alias_can_create_a_collision(self) -> None:
        """A new duplicate alias is reported after the save."""
        navigation = NavigationIndex(tree(entry("Alpha", "aliases: [Start]"), entry("Beta")))
        assert navigation.alias_collisions == ()
        navigation.update_page(page("Beta", "aliases: [Start]"))
        assert navigation.alias_collisions[0].slugs == (Slug("Alpha"), Slug("Beta"))
