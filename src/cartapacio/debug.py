# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Developer command line for inspecting a Cartapacio Wiki Folder."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from cartapacio.domain.links.graph import LinkGraph
from cartapacio.domain.links.navigation import NavigationIndex
from cartapacio.domain.links.resolver import LinkResolver, VaultIndex
from cartapacio.domain.pages.repository import RepositoryError
from cartapacio.domain.vaults.tree import (  # noqa: TC001
    VaultPageEntry,
    VaultSection,
    VaultTree,
)
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from cartapacio.infrastructure.sqlite.search import SqliteSearchIndex


class VaultTreePrinter:
    """Render a scanned vault as a deterministic, human-readable tree."""

    def render(self, tree: VaultTree) -> str:
        """Return the tree, ignored report, and collision report."""
        lines: list[str] = []
        self._render_children(tree.root, 0, lines)
        if tree.ignored:
            lines.extend(["", "Ignored:"])
            lines.extend(f"  {ignored.path.as_posix()}: {ignored.problem.value}" for ignored in tree.ignored)
        if tree.collisions:
            lines.extend(["", "Collisions:"])
            lines.extend(f"  {' <-> '.join(slug.text for slug in collision.slugs)}" for collision in tree.collisions)
        return "\n".join(lines)

    def _render_children(
        self,
        node: VaultSection | VaultPageEntry,
        depth: int,
        lines: list[str],
    ) -> None:
        """Render one node's ordered children."""
        indent = "  " * depth
        for section in node.sections:
            lines.append(f"{indent}{section.name}/")
            self._render_children(section, depth + 1, lines)
        for page in node.pages:
            suffix = "" if page.page.is_supported else " (unsupported)"
            lines.append(f"{indent}{page.name}{suffix}")
            self._render_children(page, depth + 1, lines)
        lines.extend(f"{indent}{asset.name}" for asset in node.assets)


class DebugCommand:
    """Dispatch developer subcommands over a Wiki Folder."""

    def run(self, argv: list[str]) -> int:
        """Parse and execute a debug subcommand."""
        parser = self._parser()
        arguments = parser.parse_args(argv)
        match arguments.command:
            case "scan":
                return self._scan(arguments.vault)
            case "links":
                return self._links(arguments.vault)
            case "graph":
                return self._graph(arguments.vault)
            case "aliases":
                return self._aliases(arguments.vault)
            case "search":
                return self._search(arguments.vault, arguments.query)
        parser.error(f"unknown command {arguments.command!r}")  # pragma: no cover
        return 2  # pragma: no cover

    def _parser(self) -> argparse.ArgumentParser:
        """Build the debug argument parser."""
        parser = argparse.ArgumentParser(
            prog="cartapacio.debug",
            description="Inspect a Cartapacio Wiki Folder.",
        )
        subcommands = parser.add_subparsers(dest="command", required=True)
        scan = subcommands.add_parser("scan", help="print the vault tree")
        scan.add_argument(
            "--vault",
            type=Path,
            metavar="PATH",
            required=True,
            help="Wiki Folder to scan",
        )
        links = subcommands.add_parser("links", help="print every page link")
        links.add_argument(
            "--vault",
            type=Path,
            metavar="PATH",
            required=True,
            help="Wiki Folder to inspect",
        )
        graph = subcommands.add_parser("graph", help="print backlinks, wanted, and orphaned pages")
        graph.add_argument(
            "--vault",
            type=Path,
            metavar="PATH",
            required=True,
            help="Wiki Folder to inspect",
        )
        aliases = subcommands.add_parser("aliases", help="print alias resolution and redirects")
        aliases.add_argument(
            "--vault",
            type=Path,
            metavar="PATH",
            required=True,
            help="Wiki Folder to inspect",
        )
        search = subcommands.add_parser("search", help="search page titles and bodies")
        search.add_argument(
            "--vault",
            type=Path,
            metavar="PATH",
            required=True,
            help="Wiki Folder to search",
        )
        search.add_argument(
            "--query",
            metavar="TEXT",
            required=True,
            help="text to find",
        )
        return parser

    def _scan(self, vault: Path) -> int:
        """Print a scanned vault or an error."""
        try:
            tree = FileSystemPageRepository(vault).scan()
        except (OSError, RepositoryError) as error:
            sys.stderr.write(f"error: {error}\n")
            return 1
        sys.stdout.write(f"{VaultTreePrinter().render(tree)}\n")
        return 0

    def _links(self, vault: Path) -> int:
        """Print every page link with its resolved target."""
        try:
            tree = FileSystemPageRepository(vault).scan()
        except (OSError, RepositoryError) as error:
            sys.stderr.write(f"error: {error}\n")
            return 1
        resolver = LinkResolver(VaultIndex(tree))
        scanner = SourceSpanLinkScanner()
        lines: list[str] = []
        for entry in sorted(tree.iter_pages(), key=lambda page: page.page.slug.text):
            lines.append(entry.page.slug.text)
            occurrences = scanner.scan(entry.page.to_document())
            if not occurrences:
                lines.append("  (no links)")
                continue
            for occurrence in occurrences:
                target = resolver.resolve(entry.page.slug, occurrence.destination)
                description = "unmanaged html" if not occurrence.is_managed else target.description
                lines.append(f"  {occurrence.destination} -> {description}")
        output = "\n".join(lines)
        sys.stdout.write(f"{output}\n")
        return 0

    def _graph(self, vault: Path) -> int:
        """Print backlinks, wanted pages, and orphans in a stable order."""
        try:
            tree = FileSystemPageRepository(vault).scan()
        except (OSError, RepositoryError) as error:
            sys.stderr.write(f"error: {error}\n")
            return 1
        graph = LinkGraph(tree)
        entries = [
            f"  {page.text} <- {backlink.source.text} | {backlink.text} | line {backlink.line} | {backlink.context}"
            for page in graph.pages
            for backlink in graph.backlinks(page)
        ]
        lines: list[str] = ["Backlinks:", *entries]
        if not entries:
            lines.append("  (none)")
        lines.append("Wanted:")
        wanted = graph.wanted_pages()
        if not wanted:
            lines.append("  (none)")
        for entry in wanted:
            lines.append(f"  {entry.path}")
            lines.extend(f"    {source.text}" for source in entry.sources)
        lines.append("Orphaned:")
        orphans = graph.orphaned_pages()
        if not orphans:
            lines.append("  (none)")
        lines.extend(f"  {page.text}" for page in orphans)
        output = "\n".join(lines)
        sys.stdout.write(f"{output}\n")
        return 0

    def _aliases(self, vault: Path) -> int:
        """Print aliases, collisions, redirects, and redirect problems."""
        try:
            tree = FileSystemPageRepository(vault).scan()
        except (OSError, RepositoryError) as error:
            sys.stderr.write(f"error: {error}\n")
            return 1
        navigation = NavigationIndex(tree)
        aliases = navigation.alias_entries()
        lines: list[str] = ["Aliases:", *(f"  {slug.text} <- {alias}" for alias, slug in aliases)]
        if not aliases:
            lines.append("  (none)")
        lines.append("Collisions:")
        collisions = navigation.alias_collisions
        if not collisions:
            lines.append("  (none)")
        lines.extend(
            f"  {collision.alias}: {', '.join(slug.text for slug in collision.slugs)}" for collision in collisions
        )
        lines.append("Redirects:")
        redirects = tuple(record for record in navigation.redirects() if record.problem is None)
        if not redirects:
            lines.append("  (none)")
        lines.extend(
            f"  {record.source.text} -> {record.target.text}" for record in redirects if record.target is not None
        )
        lines.append("Redirect Problems:")
        problems = navigation.redirect_problems()
        if not problems:
            lines.append("  (none)")
        lines.extend(f"  {record.source.text}: {navigation.message_for(record)}" for record in problems)
        output = "\n".join(lines)
        sys.stdout.write(f"{output}\n")
        return 0

    def _search(self, vault: Path, query: str) -> int:
        """Rebuild the index and print matching pages."""
        try:
            tree = FileSystemPageRepository(vault).scan()
        except (OSError, RepositoryError) as error:
            sys.stderr.write(f"error: {error}\n")
            return 1
        index = SqliteSearchIndex(vault)
        index.rebuild(entry.page for entry in tree.iter_pages())
        lines: list[str] = []
        for result in index.query(query):
            lines.append(f"{result.slug}: {result.title}")
            lines.append(f"  {' '.join(result.snippet.split())}")
        output = "\n".join(lines)
        if output:
            sys.stdout.write(f"{output}\n")
        return 0


if __name__ == "__main__":
    raise SystemExit(DebugCommand().run(sys.argv[1:]))
