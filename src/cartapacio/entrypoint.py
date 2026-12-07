# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Process entry point for Cartapacio."""

import sys

from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandLine


class EntryPoint:
    """Turn command-line arguments into a running application."""

    def __init__(
        self,
        application_type: type[CartapacioApplication] = CartapacioApplication,
    ) -> None:
        """Store the application type used to run the process."""
        self._application_type = application_type

    def run(self, argv: list[str]) -> int:
        """Parse arguments, build the application, and run it."""
        options = CommandLine().parse(argv)
        application = self._application_type(options)
        return application.run([sys.argv[0]])
