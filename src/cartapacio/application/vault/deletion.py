# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Trash-backed page and section deletion services."""

from __future__ import annotations

from dataclasses import dataclass

from cartapacio.domain.links.resolver import (
    LinkResolver,
    LinkTargetKind,
    VaultIndex,
)
from cartapacio.domain.links.scanner import MarkdownLinkScanner  # noqa: TC001
from cartapacio.domain.pages.repository import PageRepository  # noqa: TC001
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.domain.vaults.tree import (  # noqa: TC001
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)


@dataclass(frozen=True, slots=True)
class DeletionSummary:
    """What a deletion removes and how many links it breaks."""

    pages: int = 0
    assets: int = 0
    links: int = 0


class _DeletionTree:
    """Collect the pages, assets, and directories below a target."""

    @staticmethod
    def collect_entry(
        entry: VaultPageEntry,
        pages: list[VaultPageEntry],
        assets: list[VaultAsset],
        directories: list[VaultPath],
    ) -> None:
        pages.append(entry)
        assets.extend(entry.assets)
        directories.append(VaultPath(entry.page.slug.text))
        for page in entry.pages:
            _DeletionTree.collect_entry(page, pages, assets, directories)
        for section in entry.sections:
            _DeletionTree.collect_section(section, pages, assets, directories)

    @staticmethod
    def collect_section(
        section: VaultSection,
        pages: list[VaultPageEntry],
        assets: list[VaultAsset],
        directories: list[VaultPath],
    ) -> None:
        assets.extend(section.assets)
        directories.append(section.path)
        for page in section.pages:
            _DeletionTree.collect_entry(page, pages, assets, directories)
        for child in section.sections:
            _DeletionTree.collect_section(child, pages, assets, directories)

    @staticmethod
    def find_page(tree: VaultTree, slug: Slug) -> VaultPageEntry:
        """Return the page entry for a slug or raise when it is missing."""
        for entry in tree.iter_pages():
            if entry.page.slug == slug:
                return entry
        msg = f"page {slug} does not exist"
        raise FileNotFoundError(msg)

    @staticmethod
    def find_section(section: VaultSection, path: VaultPath) -> VaultSection | None:
        """Return the section with a matching path, if any."""
        if section.path == path:
            return section
        for page in section.pages:
            for child in page.sections:
                found = _DeletionTree.find_section(child, path)
                if found is not None:
                    return found
        for child in section.sections:
            found = _DeletionTree.find_section(child, path)
            if found is not None:
                return found
        return None

    @staticmethod
    def count_links(
        tree: VaultTree,
        scanner: MarkdownLinkScanner,
        slugs: set[Slug],
        assets: set[VaultPath],
        directories: set[VaultPath],
    ) -> int:
        """Count managed links that point at the deleted targets."""
        resolver = LinkResolver(VaultIndex(tree))
        count = 0
        for entry in tree.iter_pages():
            for occurrence in scanner.scan(entry.page.to_document()):
                if not occurrence.is_managed:
                    continue
                target = resolver.resolve(entry.page.slug, occurrence.destination)
                if (
                    (target.kind is LinkTargetKind.PAGE and target.slug in slugs)
                    or (target.kind is LinkTargetKind.ASSET and target.vault_path in assets)
                    or (target.kind is LinkTargetKind.DIRECTORY and target.vault_path in directories)
                ):
                    count += 1
        return count


class DeletePage:
    """Delete a page file and its namespace through the trash."""

    def __init__(self, repository: PageRepository, scanner: MarkdownLinkScanner) -> None:
        """Store the repository and scanner."""
        self._repository = repository
        self._scanner = scanner

    def preview(self, slug: Slug) -> DeletionSummary:
        """Return the consequences of deleting a page."""
        tree = self._repository.scan()
        entry = _DeletionTree.find_page(tree, slug)
        pages: list[VaultPageEntry] = []
        assets: list[VaultAsset] = []
        directories: list[VaultPath] = []
        _DeletionTree.collect_entry(entry, pages, assets, directories)
        links = _DeletionTree.count_links(
            tree,
            self._scanner,
            {page.page.slug for page in pages},
            {asset.path for asset in assets},
            set(directories),
        )
        return DeletionSummary(
            pages=len(pages),
            assets=len(assets),
            links=links,
        )

    def execute(self, slug: Slug) -> DeletionSummary:
        """Trash a page file and its namespace."""
        summary = self.preview(slug)
        self._repository.trash_page(slug)
        return summary


class DeleteSection:
    """Delete a section subtree through the trash."""

    def __init__(self, repository: PageRepository, scanner: MarkdownLinkScanner) -> None:
        """Store the repository and scanner."""
        self._repository = repository
        self._scanner = scanner

    def preview(self, path: VaultPath) -> DeletionSummary:
        """Return the consequences of deleting a section."""
        tree = self._repository.scan()
        section = _DeletionTree.find_section(tree.root, path)
        if section is None:
            msg = f"section {path} does not exist"
            raise FileNotFoundError(msg)
        pages: list[VaultPageEntry] = []
        assets: list[VaultAsset] = []
        directories: list[VaultPath] = []
        _DeletionTree.collect_section(section, pages, assets, directories)
        links = _DeletionTree.count_links(
            tree,
            self._scanner,
            {page.page.slug for page in pages},
            {asset.path for asset in assets},
            set(directories),
        )
        return DeletionSummary(
            pages=len(pages),
            assets=len(assets),
            links=links,
        )

    def execute(self, path: VaultPath) -> DeletionSummary:
        """Trash a section directory and its subtree."""
        summary = self.preview(path)
        self._repository.trash_section(path)
        return summary
