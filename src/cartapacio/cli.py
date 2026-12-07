# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Command-line options for the Cartapacio shell."""

import argparse
import pathlib

from cartapacio import __about__


class CommandOptions:
    """Parsed command-line options for a Cartapacio session."""

    def __init__(
        self,
        *,
        vault: pathlib.Path | None = None,
        debug: bool = False,
    ) -> None:
        """Store the parsed options."""
        self.vault = vault
        self.debug = debug


class CommandLine:
    """Parse the Cartapacio command line without initializing GTK."""

    def __init__(self) -> None:
        """Build the argument parser."""
        self._parser = argparse.ArgumentParser(
            prog="cartapacio",
            description="Browse and edit a local Markdown wiki.",
        )
        self._parser.add_argument(
            "--version",
            action="version",
            version=f"%(prog)s {__about__.__version__}",
        )
        self._parser.add_argument(
            "--vault",
            type=pathlib.Path,
            metavar="PATH",
            help="Wiki Folder to open",
        )
        self._parser.add_argument(
            "--debug",
            action="store_true",
            help="Enable debug diagnostics",
        )

    def parse(self, argv: list[str]) -> CommandOptions:
        """Parse command-line arguments into options."""
        namespace = self._parser.parse_args(argv)
        return CommandOptions(vault=namespace.vault, debug=namespace.debug)
