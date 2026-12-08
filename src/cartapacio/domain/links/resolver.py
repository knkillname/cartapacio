# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Resolve Markdown destinations to vault targets."""

from __future__ import annotations

import pathlib
import typing
import urllib.parse
from dataclasses import dataclass
from enum import StrEnum

from cartapacio.domain.pages.page import Page  # noqa: TC001
from cartapacio.domain.pages.slug import (
    Slug,
    VaultPath,
)
from cartapacio.domain.vaults.tree import (
    VaultPageEntry,  # noqa: TC001
    VaultSection,  # noqa: TC001
    VaultTree,  # noqa: TC001
)


class LinkTargetKind(StrEnum):
    """What a Markdown destination points to."""

    PAGE = "page"
    ASSET = "asset"
    DIRECTORY = "directory"
    EXTERNAL = "external"
    BROKEN = "broken"


class LinkProblem(StrEnum):
    """Reasons a destination cannot become a vault target."""

    EMPTY = "empty"
    ESCAPES_VAULT = "escapes-vault"
    MISSING = "missing"


@dataclass(frozen=True, slots=True)
class LinkTarget:
    """The resolved meaning of one Markdown destination."""

    kind: LinkTargetKind
    """Classification of the destination."""

    destination: str
    """Original destination text."""

    vault_path: VaultPath | None = None
    """Resolved vault path for an internal target."""

    slug: Slug | None = None
    """Resolved page slug for a page target."""

    fragment: str | None = None
    """Fragment preserved from the destination."""

    query: str | None = None
    """Query suffix preserved from the destination."""

    problem: LinkProblem | None = None
    """Typed reason for a broken target."""

    def __post_init__(self) -> None:
        """Require the metadata each target kind needs."""
        if self.kind is LinkTargetKind.BROKEN and self.problem is None:
            msg = "a broken link target requires a problem"
            raise ValueError(msg)
        if self.kind is not LinkTargetKind.BROKEN and self.problem is not None:
            msg = "only a broken link target carries a problem"
            raise ValueError(msg)
        if self.kind is LinkTargetKind.PAGE and self.slug is None:
            msg = "a page link target requires a slug"
            raise ValueError(msg)
        if (
            self.kind in {LinkTargetKind.PAGE, LinkTargetKind.ASSET, LinkTargetKind.DIRECTORY}
            and self.vault_path is None
        ):
            msg = "an internal link target requires a vault path"
            raise ValueError(msg)

    @property
    def description(self) -> str:
        """Return a short deterministic description for diagnostics."""
        match self.kind:
            case LinkTargetKind.PAGE:
                return f"page {self.slug}"
            case LinkTargetKind.ASSET:
                return f"asset {self.vault_path}"
            case LinkTargetKind.DIRECTORY:
                return f"directory {self.vault_path}"
            case LinkTargetKind.EXTERNAL:
                return "external"
            case LinkTargetKind.BROKEN:
                problem = typing.cast("LinkProblem", self.problem)
                return f"broken {problem.value}"
            case _:  # pragma: no cover
                msg = "unknown link target kind"
                raise ValueError(msg)


@dataclass(frozen=True, slots=True)
class AliasCollision:
    """Pages that claim the same normalized alias."""

    alias: str
    """First spelling of the alias in slug order."""

    slugs: tuple[Slug, ...]
    """Every page that claims the alias, in stable order."""


class AliasKey:
    """Normalize alias names for case-insensitive matching."""

    @staticmethod
    def normalize(alias: str) -> str:
        """Return a stable lookup key for an alias."""
        text = " ".join(alias.split()).removeprefix("./").casefold()
        return text.removesuffix(".md").rstrip("/")


class VaultIndex:
    """Lookup tables built from a scanned vault tree."""

    def __init__(self, tree: VaultTree) -> None:
        """Index every page, asset, directory, and alias in a tree."""
        self._pages: dict[str, Slug] = {}
        self._slugs: dict[str, Slug] = {}
        self._assets: set[str] = set()
        self._directories: set[str] = {VaultPath.root().as_posix()}
        self._alias_claims: dict[str, dict[str, tuple[str, Slug]]] = {}
        self._aliases: dict[str, Slug] = {}
        self._alias_display: dict[str, str] = {}
        self._alias_collisions: tuple[AliasCollision, ...] = ()
        self._collect_section(tree.root)
        self._finalize_aliases()

    def page_for_path(self, path: str) -> Slug | None:
        """Return the page whose Markdown file has this path."""
        return self._pages.get(path)

    def page_for_slug(self, slug: str) -> Slug | None:
        """Return the page whose slug matches an extensionless path."""
        return self._slugs.get(slug)

    def alias_for(self, path: str) -> Slug | None:
        """Return the page that owns an alias matching a normalized path."""
        key = AliasKey.normalize(path)
        if not key:
            return None
        slug = self._aliases.get(key)
        if slug is not None:
            return slug
        leaf = pathlib.PurePosixPath(key).name
        return self._aliases.get(leaf) if leaf != key else None

    @property
    def alias_collisions(self) -> tuple[AliasCollision, ...]:
        """Return duplicate alias claims in stable order."""
        return self._alias_collisions

    def alias_entries(self) -> tuple[tuple[str, Slug], ...]:
        """Return each winning alias and its page in stable order."""
        entries = ((self._alias_display[key], self._aliases[key]) for key in self._aliases)
        return tuple(sorted(entries, key=lambda entry: (entry[1].text, entry[0].casefold(), entry[0])))

    def update_page(self, page: Page) -> None:
        """Replace one page's path and alias claims after a save."""
        self._remove_page(page.slug)
        self._pages[VaultPath.from_slug(page.slug).as_posix()] = page.slug
        self._slugs[page.slug.text] = page.slug
        if page.is_supported:
            self._collect_aliases(page)
        self._finalize_aliases()

    def has_asset(self, path: str) -> bool:
        """Return whether an asset exists at a path."""
        return path in self._assets

    def has_directory(self, path: str) -> bool:
        """Return whether a directory or page namespace exists at a path."""
        return path in self._directories

    def _collect_section(self, section: VaultSection) -> None:
        """Index one section and its descendants."""
        self._directories.add(section.path.as_posix())
        self._assets.update(asset.path.as_posix() for asset in section.assets)
        for page in section.pages:
            self._collect_page(page)
        for child in section.sections:
            self._collect_section(child)

    def _collect_page(self, entry: VaultPageEntry) -> None:
        """Index one page entry and its descendants."""
        slug = entry.page.slug
        self._pages[VaultPath.from_slug(slug).as_posix()] = slug
        self._slugs[slug.text] = slug
        if entry.page.is_supported:
            self._collect_aliases(entry.page)
        if entry.has_namespace:
            self._directories.add(slug.text)
        self._assets.update(asset.path.as_posix() for asset in entry.assets)
        for section in entry.sections:
            self._collect_section(section)
        for page in entry.pages:
            self._collect_page(page)

    def _collect_aliases(self, page: Page) -> None:
        """Record every alias claim for one page."""
        for alias in page.header.metadata.aliases:
            key = AliasKey.normalize(alias)
            if key:
                self._alias_claims.setdefault(key, {})[page.slug.text] = (alias, page.slug)

    def _remove_page(self, slug: Slug) -> None:
        """Remove one page's path and alias claims before reindexing it."""
        self._pages.pop(VaultPath.from_slug(slug).as_posix(), None)
        self._slugs.pop(slug.text, None)
        for key in list(self._alias_claims):
            self._alias_claims[key].pop(slug.text, None)
            if not self._alias_claims[key]:
                del self._alias_claims[key]

    def _finalize_aliases(self) -> None:
        """Pick a deterministic owner for each alias and record collisions."""
        self._aliases = {}
        self._alias_display = {}
        collisions: list[AliasCollision] = []
        for key in sorted(self._alias_claims):
            claims = sorted(self._alias_claims[key].values(), key=lambda claim: claim[1].text)
            self._aliases[key] = claims[0][1]
            self._alias_display[key] = claims[0][0]
            if len(claims) > 1:
                collisions.append(
                    AliasCollision(
                        alias=claims[0][0],
                        slugs=tuple(slug for _alias, slug in claims),
                    ),
                )
        self._alias_collisions = tuple(collisions)


class LinkResolver:
    """Resolve a destination relative to a source page."""

    def __init__(self, index: VaultIndex) -> None:
        """Store the vault index used for lookups."""
        self._index = index

    def resolve(self, source: Slug, destination: str) -> LinkTarget:
        """Classify a destination without modifying the document."""
        if not destination:
            return self._broken(destination, LinkProblem.EMPTY)

        parts = urllib.parse.urlsplit(destination)
        if parts.scheme or parts.netloc or destination.startswith("//"):
            return LinkTarget(kind=LinkTargetKind.EXTERNAL, destination=destination)
        fragment = parts.fragment or None
        query = parts.query or None
        path = urllib.parse.unquote(parts.path)
        if not path:
            if fragment is None and query is None:
                return self._broken(destination, LinkProblem.EMPTY)
            return self._page(source, destination, fragment, query)

        try:
            normalized = self._normalize(source, path)
        except ValueError:
            return self._broken(destination, LinkProblem.ESCAPES_VAULT)
        return self._classify(
            destination,
            normalized,
            fragment=fragment,
            query=query,
            wants_directory=path.endswith("/"),
        )

    def _classify(
        self,
        destination: str,
        normalized: str,
        *,
        fragment: str | None,
        query: str | None,
        wants_directory: bool,
    ) -> LinkTarget:
        """Classify a normalized internal path."""
        vault_path = VaultPath(normalized)

        if wants_directory:
            return self._directory_or_broken(
                destination,
                normalized,
                vault_path,
                fragment,
                query,
            )
        slug = self._index.page_for_path(normalized) or self._index.page_for_slug(normalized)
        if slug is not None:
            return self._page(slug, destination, fragment, query)
        if self._index.has_asset(normalized):
            return self._asset(destination, vault_path, fragment, query)
        if self._index.has_directory(normalized):
            return self._directory(destination, vault_path, fragment, query)
        alias = self._index.alias_for(normalized)
        if alias is not None:
            return self._page(alias, destination, fragment, query)
        return self._broken(destination, LinkProblem.MISSING, vault_path)

    def _directory_or_broken(
        self,
        destination: str,
        normalized: str,
        vault_path: VaultPath,
        fragment: str | None,
        query: str | None,
    ) -> LinkTarget:
        """Return a directory target or a missing target."""
        if self._index.has_directory(normalized):
            return self._directory(destination, vault_path, fragment, query)
        return self._broken(destination, LinkProblem.MISSING, vault_path)

    def _normalize(self, source: Slug, path: str) -> str:
        """Resolve path segments and reject escapes from the vault root."""
        root_relative = path.startswith("/")
        relative = pathlib.PurePosixPath(path.removeprefix("/"))
        if root_relative:
            base = pathlib.PurePosixPath()
        elif source.parent is not None:
            base = pathlib.PurePosixPath(source.parent.text)
        else:
            base = pathlib.PurePosixPath()
        parts: list[str] = []
        for part in pathlib.PurePosixPath(base, relative).parts:
            if part == "..":
                if not parts:
                    msg = "destination escapes the vault"
                    raise ValueError(msg)
                parts.pop()
            else:
                parts.append(part)
        return pathlib.PurePosixPath(*parts).as_posix() if parts else "."

    def _page(
        self,
        slug: Slug,
        destination: str,
        fragment: str | None,
        query: str | None,
    ) -> LinkTarget:
        """Build a page target."""
        return LinkTarget(
            kind=LinkTargetKind.PAGE,
            destination=destination,
            vault_path=VaultPath.from_slug(slug),
            slug=slug,
            fragment=fragment,
            query=query,
        )

    @staticmethod
    def _asset(
        destination: str,
        vault_path: VaultPath,
        fragment: str | None,
        query: str | None,
    ) -> LinkTarget:
        """Build an asset target."""
        return LinkTarget(
            kind=LinkTargetKind.ASSET,
            destination=destination,
            vault_path=vault_path,
            fragment=fragment,
            query=query,
        )

    @staticmethod
    def _directory(
        destination: str,
        vault_path: VaultPath,
        fragment: str | None,
        query: str | None,
    ) -> LinkTarget:
        """Build a directory target."""
        return LinkTarget(
            kind=LinkTargetKind.DIRECTORY,
            destination=destination,
            vault_path=vault_path,
            fragment=fragment,
            query=query,
        )

    @staticmethod
    def _broken(
        destination: str,
        problem: LinkProblem,
        vault_path: VaultPath | None = None,
    ) -> LinkTarget:
        """Build a broken target."""
        return LinkTarget(
            kind=LinkTargetKind.BROKEN,
            destination=destination,
            vault_path=vault_path,
            problem=problem,
        )
