# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Run Cartapacio with ``python -m cartapacio`` or the ``cartapacio`` command."""

import sys

from cartapacio.entrypoint import EntryPoint


class CommandModule:
    """Module and console-script entry point."""

    @staticmethod
    def main() -> int:
        """Parse arguments and run the application."""
        return EntryPoint().run(sys.argv[1:])


if __name__ == "__main__":
    raise SystemExit(CommandModule.main())
