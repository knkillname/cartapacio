# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for ``python -m cartapacio``."""

import subprocess
import sys

from cartapacio import __about__


class TestModuleEntryPoint:
    """Run the real module in a subprocess."""

    def test_version(self) -> None:
        """The module prints the application version and exits cleanly."""
        result = self._run("--version")
        assert result.returncode == 0
        assert result.stdout.strip() == f"cartapacio {__about__.__version__}"

    def test_help(self) -> None:
        """The module prints help listing every option."""
        result = self._run("--help")
        assert result.returncode == 0
        for option in ("--version", "--vault", "--debug"):
            assert option in result.stdout

    def test_unknown_option(self) -> None:
        """An unknown option fails with a usage error."""
        result = self._run("--unknown")
        assert result.returncode != 0
        assert "unrecognized arguments: --unknown" in result.stderr

    @staticmethod
    def _run(*arguments: str) -> subprocess.CompletedProcess[str]:
        """Run the module with the given arguments."""
        return subprocess.run(
            [sys.executable, "-m", "cartapacio", *arguments],
            capture_output=True,
            text=True,
            check=False,
        )
