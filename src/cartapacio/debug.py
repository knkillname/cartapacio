# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Developer command line for inspecting a Cartapacio Wiki Folder."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from cartapacio.domain.link_resolver import LinkResolver, VaultIndex
from cartapacio.domain.page_repository import RepositoryError
from cartapacio.domain.vault_tree import (  # noqa: TC001
    VaultPageEntry,
    VaultSection,
    VaultTree,
)
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.markdown_link_scanner import SourceSpanLinkScanner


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


if __name__ == "__main__":
    raise SystemExit(DebugCommand().run(sys.argv[1:]))
