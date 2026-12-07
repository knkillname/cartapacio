# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Transactional page and section rename and move operations."""

from __future__ import annotations

import contextlib
import datetime
from dataclasses import dataclass, field

from cartapacio.domain.link_resolver import LinkResolver, LinkTargetKind, VaultIndex
from cartapacio.domain.link_rewriter import LinkRewriter, LinkTargetMap
from cartapacio.domain.link_scanner import MarkdownLinkScanner  # noqa: TC001
from cartapacio.domain.page import Page
from cartapacio.domain.page_repository import PageRepository  # noqa: TC001
from cartapacio.domain.slug import PageName, Slug, VaultPath
from cartapacio.domain.vault_tree import (  # noqa: TC001
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)


class CollisionError(ValueError):
    """A destination already exists and namespaces must not merge."""


@dataclass(frozen=True, slots=True)
class OperationSummary:
    """What a rename or move changed."""

    pages_moved: int = 0
    """Number of page entries that changed slug."""

    files_moved: int = 0
    """Number of page files and assets moved."""

    links_updated: int = 0
    """Number of destinations rewritten."""

    unmanaged_links: int = 0
    """Number of raw HTML links left untouched."""


@dataclass(slots=True)
class _RewriteRequest:
    """Pages, source identity, and rollback log for one rewrite pass."""

    pages: dict[Slug, Slug]
    source: Slug | None
    rename_to: PageName | None
    written: list[tuple[Slug, str]] = field(default_factory=list)


class _OperationEngine:
    """Shared move, rewrite, and rollback machinery."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and link scanner."""
        self._repository = repository
        self._scanner = scanner

    def preview_rename(self, source: Slug, destination: Slug) -> OperationSummary:
        """Compute the summary of a rename without changing the vault."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        self._require_page(index, source)
        self._require_page_parent(index, destination)
        self._require_free_page(index, destination)
        pages, assets, directories = self._page_maps(tree, source, destination)
        rewriter = LinkRewriter(
            self._scanner,
            index,
            LinkTargetMap(pages=pages, assets=assets, directories=directories),
        )
        links = 0
        unmanaged = 0
        for entry in tree.iter_pages():
            old_slug = entry.page.slug
            new_slug = pages.get(old_slug, old_slug)
            document = entry.page.to_document()
            if old_slug == source:
                document = entry.page.rename_display(destination.leaf).to_document()
            result = rewriter.rewrite(old_slug, new_slug, document)
            links += len(result.changes)
            unmanaged += len(result.unmanaged)
        return OperationSummary(
            pages_moved=len(pages),
            files_moved=len(pages) + len(assets),
            links_updated=links,
            unmanaged_links=unmanaged,
        )

    def rename_page(self, source: Slug, destination: Slug) -> OperationSummary:
        """Rename a page and its namespace, including its H1."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        self._require_page(index, source)
        self._require_page_parent(index, destination)
        self._require_free_page(index, destination)

        pages, assets, directories = self._page_maps(tree, source, destination)
        rewriter = LinkRewriter(
            self._scanner,
            index,
            LinkTargetMap(pages=pages, assets=assets, directories=directories),
        )
        written: list[tuple[Slug, str]] = []
        try:
            self._repository.move_namespace(source, destination)
            links, unmanaged = self._rewrite_pages(
                tree,
                rewriter,
                _RewriteRequest(
                    pages=pages,
                    source=source,
                    rename_to=destination.leaf,
                    written=written,
                ),
            )
        except BaseException:
            with contextlib.suppress(Exception):
                self._repository.move_namespace(destination, source)
            self._restore(written)
            raise
        return OperationSummary(
            pages_moved=len(pages),
            files_moved=len(pages) + len(assets),
            links_updated=links,
            unmanaged_links=unmanaged,
        )

    def preview_move_page(self, source: Slug, destination: Slug) -> OperationSummary:
        """Compute the summary of a page move without changing the vault."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        self._require_page(index, source)
        self._require_page_parent(index, destination)
        self._require_free_page(index, destination)
        pages, assets, directories = self._page_maps(tree, source, destination)
        rewriter = LinkRewriter(
            self._scanner,
            index,
            LinkTargetMap(pages=pages, assets=assets, directories=directories),
        )
        links = 0
        unmanaged = 0
        for entry in tree.iter_pages():
            old_slug = entry.page.slug
            new_slug = pages.get(old_slug, old_slug)
            result = rewriter.rewrite(
                old_slug,
                new_slug,
                entry.page.to_document(),
            )
            links += len(result.changes)
            unmanaged += len(result.unmanaged)
        return OperationSummary(
            pages_moved=len(pages),
            files_moved=len(pages) + len(assets),
            links_updated=links,
            unmanaged_links=unmanaged,
        )

    def move_page(self, source: Slug, destination: Slug) -> OperationSummary:
        """Move a page and its namespace without changing its H1."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        self._require_page(index, source)
        self._require_page_parent(index, destination)
        self._require_free_page(index, destination)

        pages, assets, directories = self._page_maps(tree, source, destination)
        rewriter = LinkRewriter(
            self._scanner,
            index,
            LinkTargetMap(pages=pages, assets=assets, directories=directories),
        )
        written: list[tuple[Slug, str]] = []
        try:
            self._repository.move_namespace(source, destination)
            links, unmanaged = self._rewrite_pages(
                tree,
                rewriter,
                _RewriteRequest(
                    pages=pages,
                    source=source,
                    rename_to=None,
                    written=written,
                ),
            )
        except BaseException:
            with contextlib.suppress(Exception):
                self._repository.move_namespace(destination, source)
            self._restore(written)
            raise
        return OperationSummary(
            pages_moved=len(pages),
            files_moved=len(pages) + len(assets),
            links_updated=links,
            unmanaged_links=unmanaged,
        )

    def preview_section(
        self,
        source: VaultPath,
        destination: VaultPath,
    ) -> OperationSummary:
        """Compute the summary of a section move without changing the vault."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        self._require_section(index, source)
        self._require_section_parent(index, destination)
        self._require_free_section(index, destination)
        pages: dict[Slug, Slug] = {}
        assets: dict[VaultPath, VaultPath] = {}
        directories: dict[VaultPath, VaultPath] = {}
        source_text = source.as_posix()
        destination_text = destination.as_posix()
        for entry in tree.iter_pages():
            slug = entry.page.slug
            if slug.text.startswith(f"{source_text}/"):
                suffix = slug.text[len(source_text) :]
                pages[slug] = Slug(f"{destination_text}{suffix}")
        self._collect_moved_paths(
            tree.root,
            source_text,
            destination_text,
            assets,
            directories,
        )
        rewriter = LinkRewriter(
            self._scanner,
            index,
            LinkTargetMap(pages=pages, assets=assets, directories=directories),
        )
        links = 0
        unmanaged = 0
        for entry in tree.iter_pages():
            old_slug = entry.page.slug
            new_slug = pages.get(old_slug, old_slug)
            result = rewriter.rewrite(
                old_slug,
                new_slug,
                entry.page.to_document(),
            )
            links += len(result.changes)
            unmanaged += len(result.unmanaged)
        return OperationSummary(
            pages_moved=len(pages),
            files_moved=len(pages) + len(assets),
            links_updated=links,
            unmanaged_links=unmanaged,
        )

    def move_section(
        self,
        source: VaultPath,
        destination: VaultPath,
    ) -> OperationSummary:
        """Move a section directory and rewrite links to its contents."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        self._require_section(index, source)
        self._require_section_parent(index, destination)
        self._require_free_section(index, destination)

        pages: dict[Slug, Slug] = {}
        assets: dict[VaultPath, VaultPath] = {}
        directories: dict[VaultPath, VaultPath] = {}
        source_text = source.as_posix()
        destination_text = destination.as_posix()
        for entry in tree.iter_pages():
            slug = entry.page.slug
            if slug.text.startswith(f"{source_text}/"):
                suffix = slug.text[len(source_text) :]
                pages[slug] = Slug(f"{destination_text}{suffix}")
        self._collect_moved_paths(
            tree.root,
            source_text,
            destination_text,
            assets,
            directories,
        )
        rewriter = LinkRewriter(
            self._scanner,
            index,
            LinkTargetMap(pages=pages, assets=assets, directories=directories),
        )
        written: list[tuple[Slug, str]] = []
        try:
            self._repository.move_section(source, destination)
            links, unmanaged = self._rewrite_pages(
                tree,
                rewriter,
                _RewriteRequest(
                    pages=pages,
                    source=None,
                    rename_to=None,
                    written=written,
                ),
            )
        except BaseException:
            with contextlib.suppress(Exception):
                self._repository.move_section(destination, source)
            self._restore(written)
            raise
        return OperationSummary(
            pages_moved=len(pages),
            files_moved=len(pages) + len(assets),
            links_updated=links,
            unmanaged_links=unmanaged,
        )

    def _rewrite_pages(
        self,
        tree: VaultTree,
        rewriter: LinkRewriter,
        request: _RewriteRequest,
    ) -> tuple[int, int]:
        """Rewrite every page, writing only documents that changed."""
        links = 0
        unmanaged = 0
        for entry in tree.iter_pages():
            old_slug = entry.page.slug
            new_slug = request.pages.get(old_slug, old_slug)
            original = entry.page.to_document()
            document = original
            if request.rename_to is not None and request.source is not None and old_slug == request.source:
                document = entry.page.rename_display(request.rename_to).to_document()
            result = rewriter.rewrite(old_slug, new_slug, document)
            links += len(result.changes)
            unmanaged += len(result.unmanaged)
            if result.document == original:
                continue
            request.written.append((old_slug, original))
            self._repository.write_page(
                Page.from_document(f"{new_slug}.md", result.document),
            )
        return links, unmanaged

    def _restore(self, written: list[tuple[Slug, str]]) -> None:
        """Restore rewritten documents after a failure."""
        for slug, document in reversed(written):
            with contextlib.suppress(Exception):
                self._repository.write_page(
                    Page.from_document(f"{slug}.md", document),
                )

    @staticmethod
    def _page_maps(
        tree: VaultTree,
        source: Slug,
        destination: Slug,
    ) -> tuple[dict[Slug, Slug], dict[VaultPath, VaultPath], dict[VaultPath, VaultPath]]:
        """Build page, asset, and directory maps for a page move."""
        pages: dict[Slug, Slug] = {}
        assets: dict[VaultPath, VaultPath] = {}
        directories: dict[VaultPath, VaultPath] = {}
        source_text = source.text
        destination_text = destination.text
        for entry in tree.iter_pages():
            slug = entry.page.slug
            if slug.text == source_text or slug.text.startswith(f"{source_text}/"):
                suffix = slug.text[len(source_text) :]
                pages[slug] = Slug(f"{destination_text}{suffix}")
        _OperationEngine._collect_moved_paths(
            tree.root,
            source_text,
            destination_text,
            assets,
            directories,
        )
        return pages, assets, directories

    @staticmethod
    def _collect_moved_paths(
        section: VaultSection,
        source: str,
        destination: str,
        assets: dict[VaultPath, VaultPath],
        directories: dict[VaultPath, VaultPath],
    ) -> None:
        """Map assets and directories whose paths start with the source."""
        for asset in section.assets:
            _OperationEngine._map_path(asset.path, source, destination, assets)
        _OperationEngine._map_path(section.path, source, destination, directories)
        for page in section.pages:
            _OperationEngine._map_path(
                VaultPath(page.page.slug.text),
                source,
                destination,
                directories,
            )
            for asset in page.assets:
                _OperationEngine._map_path(asset.path, source, destination, assets)
            for child in page.sections:
                _OperationEngine._collect_moved_paths(
                    child,
                    source,
                    destination,
                    assets,
                    directories,
                )
        for child in section.sections:
            _OperationEngine._collect_moved_paths(
                child,
                source,
                destination,
                assets,
                directories,
            )

    @staticmethod
    def _map_path(
        path: VaultPath,
        source: str,
        destination: str,
        mapping: dict[VaultPath, VaultPath],
    ) -> None:
        """Map a path when it is the source or below it."""
        text = path.as_posix()
        if text == source or text.startswith(f"{source}/"):
            suffix = text[len(source) :]
            mapping[path] = VaultPath(f"{destination}{suffix}")

    @staticmethod
    def _require_page(index: VaultIndex, source: Slug) -> None:
        """Require a page file at the source slug."""
        if index.page_for_slug(source.text) is None:
            msg = f"page {source} does not exist"
            raise FileNotFoundError(msg)

    @staticmethod
    def _require_page_parent(index: VaultIndex, destination: Slug) -> None:
        """Require the destination parent to be a directory."""
        parent = destination.parent
        if parent is not None and not index.has_directory(parent.text):
            msg = f"destination parent {parent} does not exist"
            raise FileNotFoundError(msg)

    @staticmethod
    def _require_free_page(index: VaultIndex, destination: Slug) -> None:
        """Refuse a page destination that would merge namespaces."""
        if index.page_for_slug(destination.text) is not None or index.has_directory(
            destination.text,
        ):
            msg = f"destination page {destination} already exists"
            raise CollisionError(msg)

    @staticmethod
    def _require_section(index: VaultIndex, source: VaultPath) -> None:
        """Require a section directory at the source path."""
        if source.is_root or not index.has_directory(source.as_posix()):
            msg = f"section {source} does not exist"
            raise FileNotFoundError(msg)

    @staticmethod
    def _require_section_parent(index: VaultIndex, destination: VaultPath) -> None:
        """Require the destination parent to be a directory."""
        parent = destination.parent
        if parent is not None and not index.has_directory(parent.as_posix()):
            msg = f"destination parent {parent} does not exist"
            raise FileNotFoundError(msg)

    @staticmethod
    def _require_free_section(index: VaultIndex, destination: VaultPath) -> None:
        """Refuse a section destination that already exists."""
        if index.has_directory(destination.as_posix()):
            msg = f"destination directory {destination} already exists"
            raise CollisionError(msg)


class RenamePage:
    """Rename a page and update its H1 and links."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(self, source: Slug, name: PageName) -> OperationSummary:
        """Rename the page leaf while keeping its parent."""
        parent = source.parent
        destination = parent.child(name) if parent is not None else Slug(name.text)
        return self._engine.rename_page(source, destination)

    def preview(self, source: Slug, name: PageName) -> OperationSummary:
        """Return the rename summary without changing the vault."""
        parent = source.parent
        destination = parent.child(name) if parent is not None else Slug(name.text)
        return self._engine.preview_rename(source, destination)


class MovePage:
    """Move a page and its namespace without changing its H1."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(
        self,
        source: Slug,
        destination_parent: Slug | None,
    ) -> OperationSummary:
        """Move the page under another parent, or to the root."""
        destination = (
            destination_parent.child(source.leaf) if destination_parent is not None else Slug(source.leaf.text)
        )
        return self._engine.move_page(source, destination)

    def preview(
        self,
        source: Slug,
        destination_parent: Slug | None,
    ) -> OperationSummary:
        """Return the move summary without changing the vault."""
        destination = (
            destination_parent.child(source.leaf) if destination_parent is not None else Slug(source.leaf.text)
        )
        return self._engine.preview_move_page(source, destination)


class RenameSection:
    """Rename a section directory and update links to its contents."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(self, source: VaultPath, name: PageName) -> OperationSummary:
        """Rename the section leaf while keeping its parent."""
        parent = source.parent
        destination = parent.child(name.text) if parent is not None else VaultPath(name.text)
        return self._engine.move_section(source, destination)

    def preview(self, source: VaultPath, name: PageName) -> OperationSummary:
        """Return the section rename summary without changing the vault."""
        parent = source.parent
        destination = parent.child(name.text) if parent is not None else VaultPath(name.text)
        return self._engine.preview_section(source, destination)


class MoveSection:
    """Move a section directory and update links to its contents."""

    def __init__(
        self,
        repository: PageRepository,
        scanner: MarkdownLinkScanner,
    ) -> None:
        """Store the repository and scanner."""
        self._engine = _OperationEngine(repository, scanner)

    def execute(
        self,
        source: VaultPath,
        destination_parent: VaultPath | None,
    ) -> OperationSummary:
        """Move the section under another parent, or to the root."""
        name = source.path.name
        destination = destination_parent.child(name) if destination_parent is not None else VaultPath(name)
        return self._engine.move_section(source, destination)

    def preview(
        self,
        source: VaultPath,
        destination_parent: VaultPath | None,
    ) -> OperationSummary:
        """Return the section move summary without changing the vault."""
        name = source.path.name
        destination = destination_parent.child(name) if destination_parent is not None else VaultPath(name)
        return self._engine.preview_section(source, destination)


class CreatePage:
    """Create a page with a valid header and display name."""

    def __init__(self, repository: PageRepository) -> None:
        """Store the repository."""
        self._repository = repository

    def execute(
        self,
        parent: Slug | None,
        name: PageName,
        *,
        created: datetime.datetime | None = None,
    ) -> Page:
        """Create a page under a parent section or at the root."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        slug = parent.child(name) if parent is not None else Slug(name.text)
        if parent is not None and not (
            index.has_directory(parent.text) or index.page_for_slug(parent.text) is not None
        ):
            msg = f"destination parent {parent} does not exist"
            raise FileNotFoundError(msg)
        existing = {entry.page.slug.collision_key for entry in tree.iter_pages()}
        if slug.collision_key in existing or index.has_directory(slug.text):
            msg = f"page {slug} already exists"
            raise CollisionError(msg)
        page = Page.create(
            slug,
            created or datetime.datetime.now(datetime.UTC),
        )
        self._repository.create_page(page)
        return page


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


def _find_page(tree: VaultTree, slug: Slug) -> VaultPageEntry:
    for entry in tree.iter_pages():
        if entry.page.slug == slug:
            return entry
    msg = f"page {slug} does not exist"
    raise FileNotFoundError(msg)


def _find_section(section: VaultSection, path: VaultPath) -> VaultSection | None:
    if section.path == path:
        return section
    for page in section.pages:
        for child in page.sections:
            found = _find_section(child, path)
            if found is not None:
                return found
    for child in section.sections:
        found = _find_section(child, path)
        if found is not None:
            return found
    return None


def _count_deleted_links(
    tree: VaultTree,
    scanner: MarkdownLinkScanner,
    slugs: set[Slug],
    assets: set[VaultPath],
    directories: set[VaultPath],
) -> int:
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
        entry = _find_page(tree, slug)
        pages: list[VaultPageEntry] = []
        assets: list[VaultAsset] = []
        directories: list[VaultPath] = []
        _DeletionTree.collect_entry(entry, pages, assets, directories)
        links = _count_deleted_links(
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
        section = _find_section(tree.root, path)
        if section is None:
            msg = f"section {path} does not exist"
            raise FileNotFoundError(msg)
        pages: list[VaultPageEntry] = []
        assets: list[VaultAsset] = []
        directories: list[VaultPath] = []
        _DeletionTree.collect_section(section, pages, assets, directories)
        links = _count_deleted_links(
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
