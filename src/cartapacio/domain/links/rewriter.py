# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Rewrite Markdown link destinations without reserializing a page."""

from __future__ import annotations

import posixpath
import typing
import urllib.parse
from collections.abc import Mapping  # noqa: TC003
from dataclasses import dataclass, field

from cartapacio.domain.links.resolver import (
    LinkResolver,
    LinkTarget,
    LinkTargetKind,
    VaultIndex,
)
from cartapacio.domain.links.scanner import (  # noqa: TC001
    LinkKind,
    LinkOccurrence,
    LinkStyle,
    MarkdownLinkScanner,
)
from cartapacio.domain.pages.slug import Slug, VaultPath

_SAFE_PATH = "/._-~"


@dataclass(frozen=True, slots=True)
class LinkTargetMap:
    """Old-to-new locations for links that an operation moves."""

    pages: Mapping[Slug, Slug] = field(default_factory=dict)
    """Page slug renames and moves."""

    assets: Mapping[VaultPath, VaultPath] = field(default_factory=dict)
    """Asset path moves."""

    directories: Mapping[VaultPath, VaultPath] = field(default_factory=dict)
    """Directory path moves."""

    def page(self, slug: Slug) -> Slug | None:
        """Return the new slug for a page."""
        return self.pages.get(slug)

    def asset(self, path: VaultPath) -> VaultPath | None:
        """Return the new path for an asset."""
        return self.assets.get(path)

    def directory(self, path: VaultPath) -> VaultPath | None:
        """Return the new path for a directory."""
        return self.directories.get(path)


@dataclass(frozen=True, slots=True)
class LinkRewrite:
    """One destination changed by the rewriter."""

    source: Slug
    """Page slug the link belongs to."""

    old_destination: str
    """Destination before rewriting."""

    new_destination: str
    """Destination after rewriting."""

    style: LinkStyle
    """Markdown form of the occurrence."""

    kind: LinkKind
    """Link or image."""

    definition: bool
    """Whether the rewritten occurrence is a reference definition."""


@dataclass(frozen=True, slots=True)
class RewriteResult:
    """A rewritten document and the links it changed."""

    document: str
    """Rewritten page document."""

    changes: tuple[LinkRewrite, ...] = ()
    """Destinations that changed, in source order."""

    unmanaged: tuple[LinkOccurrence, ...] = ()
    """Raw HTML occurrences left untouched."""


class LinkRewriter:
    """Rewrite only destinations whose resolved targets moved."""

    def __init__(
        self,
        scanner: MarkdownLinkScanner,
        old_index: VaultIndex,
        targets: LinkTargetMap,
    ) -> None:
        """Store the scanner, old vault index, and target map."""
        self._scanner = scanner
        self._resolver = LinkResolver(old_index)
        self._targets = targets

    def rewrite(
        self,
        source: Slug,
        new_source: Slug,
        document: str,
    ) -> RewriteResult:
        """Rewrite mapped destinations in one page document."""
        changes: list[LinkRewrite] = []
        replacements: list[tuple[LinkOccurrence, str]] = []
        unmanaged: list[LinkOccurrence] = []
        for occurrence in self._scanner.scan(document):
            if not occurrence.is_managed:
                unmanaged.append(occurrence)
                continue
            target = self._resolver.resolve(source, occurrence.destination)
            replacement = self._replacement(occurrence, target, new_source)
            if replacement is None or replacement == occurrence.destination:
                continue
            changes.append(
                LinkRewrite(
                    source=source,
                    old_destination=occurrence.destination,
                    new_destination=replacement,
                    style=occurrence.style,
                    kind=occurrence.kind,
                    definition=occurrence.definition,
                ),
            )
            replacements.append((occurrence, replacement))

        rewritten = document
        for occurrence, replacement in reversed(replacements):
            rewritten = occurrence.splice(rewritten, replacement)
        return RewriteResult(
            document=rewritten,
            changes=tuple(changes),
            unmanaged=tuple(unmanaged),
        )

    def _replacement(
        self,
        occurrence: LinkOccurrence,
        target: LinkTarget,
        new_source: Slug,
    ) -> str | None:
        """Return a rewritten destination for a mapped target."""
        match target.kind:
            case LinkTargetKind.PAGE:
                return self._page_replacement(occurrence, target, new_source)
            case LinkTargetKind.ASSET:
                return self._asset_replacement(occurrence, target, new_source)
            case LinkTargetKind.DIRECTORY:
                return self._directory_replacement(occurrence, target, new_source)
            case _:
                return None

    def _page_replacement(
        self,
        occurrence: LinkOccurrence,
        target: LinkTarget,
        new_source: Slug,
    ) -> str | None:
        """Return a page destination when the page moved."""
        new_slug = self._targets.page(typing.cast("Slug", target.slug))
        if new_slug is None:
            return None
        new_path = VaultPath.from_slug(new_slug).as_posix()
        if not urllib.parse.urlsplit(occurrence.destination).path.endswith(".md"):
            new_path = new_path.removesuffix(".md")
        return self._format(
            occurrence.destination,
            new_path,
            new_source,
            directory=False,
        )

    def _asset_replacement(
        self,
        occurrence: LinkOccurrence,
        target: LinkTarget,
        new_source: Slug,
    ) -> str | None:
        """Return an asset destination when the asset moved."""
        new_asset = self._targets.asset(typing.cast("VaultPath", target.vault_path))
        if new_asset is None:
            return None
        return self._format(
            occurrence.destination,
            new_asset.as_posix(),
            new_source,
            directory=False,
        )

    def _directory_replacement(
        self,
        occurrence: LinkOccurrence,
        target: LinkTarget,
        new_source: Slug,
    ) -> str | None:
        """Return a directory destination when the directory moved."""
        new_directory = self._targets.directory(
            typing.cast("VaultPath", target.vault_path),
        )
        if new_directory is None:
            return None
        return self._format(
            occurrence.destination,
            new_directory.as_posix(),
            new_source,
            directory=True,
        )

    @staticmethod
    def _format(
        original: str,
        new_path: str,
        new_source: Slug,
        *,
        directory: bool,
    ) -> str:
        """Rebuild a destination while preserving style and suffix."""
        parts = urllib.parse.urlsplit(original)
        root_style = urllib.parse.unquote(parts.path).startswith("/")
        if root_style:
            path = f"/{urllib.parse.quote(new_path, safe=_SAFE_PATH)}"
        else:
            base = new_source.parent.text if new_source.parent is not None else "."
            relative = posixpath.relpath(new_path, start=base)
            path = urllib.parse.quote(relative, safe=_SAFE_PATH)
        if directory:
            path = f"{path.rstrip('/')}/"
        suffix = ""
        if parts.query:
            suffix += f"?{parts.query}"
        if parts.fragment:
            suffix += f"#{parts.fragment}"
        return f"{path}{suffix}"
