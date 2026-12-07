# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Read and write a Wiki Folder on the local filesystem."""

from __future__ import annotations

import contextlib
import operator
import os
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

from cartapacio.domain.pages.page import Page, PageDocumentError
from cartapacio.domain.pages.repository import (
    DestinationExistsError,
    VaultError,
)
from cartapacio.domain.pages.slug import Slug, VaultPath
from cartapacio.domain.vaults.order import VaultOrdering
from cartapacio.domain.vaults.tree import (
    IgnoredFile,
    PageCollision,
    ScanProblem,
    VaultAsset,
    VaultPageEntry,
    VaultSection,
    VaultTree,
)
from cartapacio.infrastructure.atomic import AtomicWriter
from cartapacio.infrastructure.trash import TrashService

_MARKDOWN_SUFFIX = ".md"

if TYPE_CHECKING:
    from collections.abc import Callable


@dataclass(slots=True)
class _ScanState:
    """Mutable reports collected during one recursive scan."""

    ignored: list[IgnoredFile] = field(default_factory=list)
    collisions: list[PageCollision] = field(default_factory=list)


class FileSystemPageRepository:
    """Primitive page repository backed by a local directory."""

    def __init__(
        self,
        root: Path,
        *,
        ordering: VaultOrdering | None = None,
    ) -> None:
        """Validate the vault root and store the collation strategy."""
        expanded = root.expanduser()
        if not expanded.is_dir():
            msg = f"vault root {root} is not a directory"
            raise VaultError(msg)
        self._root = expanded.resolve()
        self._ordering = ordering or VaultOrdering()

    def scan(self) -> VaultTree:
        """Walk the vault and return its tree plus ignored and collision reports."""
        state = _ScanState()
        root = self._scan_section(
            self._root,
            VaultPath.root(),
            self._root.name,
            state,
        )
        ignored = tuple(sorted(state.ignored, key=operator.attrgetter("sort_key")))
        collisions = tuple(
            sorted(state.collisions, key=operator.attrgetter("sort_key")),
        )
        return VaultTree(root=root, ignored=ignored, collisions=collisions)

    def read_page(self, slug: Slug) -> Page:
        """Read a page without translating its line endings."""
        path = self._page_path(slug)
        document = path.read_bytes().decode("utf-8")
        return Page.from_document(VaultPath.from_slug(slug).as_posix(), document)

    def write_page(self, page: Page) -> None:
        """Atomically write a page without creating parent directories."""
        AtomicWriter.atomic_write_text(self._page_path(page.slug), page.to_document())

    def create_page(self, page: Page) -> None:
        """Create a page, creating missing namespace directories lazily."""
        path = self._page_path(page.slug)
        path.parent.mkdir(parents=True, exist_ok=True)
        AtomicWriter.atomic_write_text(path, page.to_document())

    def attachment_destination(self, slug: Slug, filename: str) -> VaultPath:
        """Return a collision-safe attachment path inside a page namespace."""
        name = filename.strip()
        if not name or name in {".", ".."}:
            msg = "attachment name must not be empty"
            raise ValueError(msg)
        if "/" in name or "\\" in name:
            msg = f"attachment name {name!r} must not contain path separators"
            raise ValueError(msg)
        if name.startswith("."):
            msg = f"attachment name {name!r} must not be hidden"
            raise ValueError(msg)
        if name.casefold().endswith(_MARKDOWN_SUFFIX):
            msg = f"attachment name {name!r} must not be a Markdown file"
            raise ValueError(msg)
        namespace = self._root / slug.text
        existing: set[str] = set()
        if namespace.is_dir():
            existing = {entry.name.casefold() for entry in self._visible_entries(namespace)}
        stem, suffix = os.path.splitext(name)
        candidate = name
        counter = 2
        while candidate.casefold() in existing:
            candidate = f"{stem}-{counter}{suffix}"
            counter += 1
        return VaultPath(f"{slug.text}/{candidate}")

    def add_attachment(
        self,
        slug: Slug,
        source: Path,
        filename: str | None = None,
        *,
        progress: Callable[[int, int], None] | None = None,
    ) -> VaultPath:
        """Copy an attachment into a page namespace and return its path."""
        if not source.is_file():
            raise FileNotFoundError(source)
        destination = self.attachment_destination(slug, filename or source.name)
        target = self._root / destination.as_posix()
        target.parent.mkdir(parents=True, exist_ok=True)
        total = source.stat().st_size
        copied = 0
        descriptor, temporary_name = tempfile.mkstemp(
            dir=target.parent,
            prefix=f".{target.name}.",
            suffix=".tmp",
        )
        temporary = Path(temporary_name)
        try:
            with os.fdopen(descriptor, "wb") as output, source.open("rb") as input_file:
                while chunk := input_file.read(1024 * 1024):
                    output.write(chunk)
                    copied += len(chunk)
                    if progress is not None:
                        progress(copied, total)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, target)
        except BaseException:
            with contextlib.suppress(OSError):
                temporary.unlink(missing_ok=True)
            raise
        return destination

    def move_page(self, source: Slug, destination: Slug) -> None:
        """Move only the source Markdown file to the destination slug."""
        source_path = self._page_path(source)
        destination_path = self._page_path(destination)
        if not source_path.is_file():
            raise FileNotFoundError(source_path)
        if destination_path.exists():
            msg = f"destination page {destination} already exists"
            raise DestinationExistsError(msg)
        source_path.rename(destination_path)

    def delete_page(self, slug: Slug) -> None:
        """Delete only the page Markdown file."""
        self._page_path(slug).unlink()

    def trash_page(self, slug: Slug) -> None:
        """Move a page file and its namespace directory to the trash."""
        page = self._page_path(slug)
        if page.is_file():
            TrashService.trash(page)
        namespace = self._root / slug.text
        if namespace.is_dir():
            TrashService.trash(namespace)

    def trash_section(self, path: VaultPath) -> None:
        """Move a section directory and its subtree to the trash."""
        target = self._root / path.as_posix()
        if not target.is_dir():
            raise FileNotFoundError(target)
        TrashService.trash(target)

    def move_namespace(self, source: Slug, destination: Slug) -> None:
        """Move a page file and its namespace directory, rolling back on failure."""
        source_file = self._page_path(source)
        destination_file = self._page_path(destination)
        source_directory = self._root / source.text
        destination_directory = self._root / destination.text
        if not source_file.is_file() and not source_directory.is_dir():
            raise FileNotFoundError(source_file)
        if destination_file.exists() or destination_directory.exists():
            msg = f"destination page {destination} already exists"
            raise DestinationExistsError(msg)

        moved_directory = False
        try:
            if source_directory.is_dir():
                source_directory.rename(destination_directory)
                moved_directory = True
            if source_file.is_file():
                source_file.rename(destination_file)
        except BaseException:
            if moved_directory:
                destination_directory.rename(source_directory)
            raise

    def move_section(self, source: VaultPath, destination: VaultPath) -> None:
        """Move a section directory without merging namespaces."""
        source_path = self._root / source.as_posix()
        destination_path = self._root / destination.as_posix()
        if not source_path.is_dir():
            raise FileNotFoundError(source_path)
        if destination_path.exists():
            msg = f"destination directory {destination} already exists"
            raise DestinationExistsError(msg)
        source_path.rename(destination_path)

    def _scan_section(
        self,
        directory: Path,
        vault_path: VaultPath,
        name: str,
        state: _ScanState,
    ) -> VaultSection:
        """Scan a directory that is a section."""
        sections, pages, assets = self._scan_children(directory, vault_path, state)
        return VaultSection(
            name=name,
            path=vault_path,
            sections=sections,
            pages=pages,
            assets=assets,
        )

    def _scan_children(
        self,
        directory: Path,
        vault_path: VaultPath,
        state: _ScanState,
    ) -> tuple[tuple[VaultSection, ...], tuple[VaultPageEntry, ...], tuple[VaultAsset, ...]]:
        """Classify the direct children of a section or page namespace."""
        entries = self._visible_entries(directory)
        files = [entry for entry in entries if entry.is_file(follow_symlinks=False)]
        directories = {entry.name: Path(entry.path) for entry in entries if entry.is_dir(follow_symlinks=False)}

        pages_by_stem: dict[str, Page] = {}
        assets: list[VaultAsset] = []
        for entry in files:
            path = Path(entry.path)
            relative = self._relative(path)
            if path.name.endswith(_MARKDOWN_SUFFIX):
                self._classify_page(path, relative, pages_by_stem, state)
            else:
                assets.append(VaultAsset(path=relative))

        sections = [
            self._scan_section(directory, vault_path.child(name), name, state)
            for name, directory in directories.items()
            if name not in pages_by_stem
        ]
        pages = [
            self._page_entry(page, directories.get(stem), vault_path, state) for stem, page in pages_by_stem.items()
        ]

        sections.sort(key=lambda section: self._ordering.key(section.name))
        pages.sort(key=lambda page: self._ordering.key(page.name))
        assets.sort(key=lambda asset: self._ordering.key(asset.name))

        self._record_collisions(pages, state)
        return tuple(sections), tuple(pages), tuple(assets)

    def _page_entry(
        self,
        page: Page,
        directory: Path | None,
        vault_path: VaultPath,
        state: _ScanState,
    ) -> VaultPageEntry:
        """Build a page entry and attach its namespace when one exists."""
        if directory is None:
            return VaultPageEntry(page=page)
        sections, pages, assets = self._scan_children(
            directory,
            vault_path.child(page.slug.leaf.text),
            state,
        )
        return VaultPageEntry(
            page=page,
            has_namespace=True,
            sections=sections,
            pages=pages,
            assets=assets,
        )

    def _classify_page(
        self,
        path: Path,
        relative: VaultPath,
        pages_by_stem: dict[str, Page],
        state: _ScanState,
    ) -> None:
        """Turn a Markdown file into a page or an ignored report entry."""
        document, problem = self._read_document(path)
        if document is None:
            state.ignored.append(
                IgnoredFile(path=relative, problem=problem or ScanProblem.UNREADABLE),
            )
            return
        try:
            page = Page.from_document(relative.as_posix(), document)
        except PageDocumentError as error:
            state.ignored.append(IgnoredFile(path=relative, problem=error.problem))
        else:
            pages_by_stem[path.stem] = page

    def _record_collisions(
        self,
        pages: list[VaultPageEntry],
        state: _ScanState,
    ) -> None:
        """Group sibling pages whose names differ only by case."""
        groups: dict[str, list[Slug]] = {}
        for entry in pages:
            slug = entry.page.slug
            groups.setdefault(slug.collision_key, []).append(slug)
        for slugs in groups.values():
            if len(slugs) > 1:
                state.collisions.append(
                    PageCollision(slugs=tuple(sorted(slugs, key=str))),
                )

    def _visible_entries(self, directory: Path) -> list[os.DirEntry[str]]:
        """Return non-hidden entries without following symbolic links."""
        with os.scandir(directory) as entries:
            return [entry for entry in entries if not entry.name.startswith(".") and not entry.is_symlink()]

    def _read_document(self, path: Path) -> tuple[str | None, ScanProblem | None]:
        """Read exact UTF-8 text or return a scanner-level problem."""
        try:
            data = path.read_bytes()
        except OSError:
            return None, ScanProblem.UNREADABLE
        try:
            return data.decode("utf-8"), None
        except UnicodeDecodeError:
            return None, ScanProblem.INVALID_ENCODING

    def _relative(self, path: Path) -> VaultPath:
        """Return a vault-relative path for a filesystem path."""
        return VaultPath(path.relative_to(self._root).as_posix())

    def _page_path(self, slug: Slug) -> Path:
        """Return the filesystem path of a page slug."""
        return self._root / VaultPath.from_slug(slug).as_posix()
