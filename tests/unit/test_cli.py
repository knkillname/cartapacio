# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for command-line parsing."""

import pathlib

import pytest

from cartapacio import __about__
from cartapacio.cli import CommandLine


class TestCommandLine:
    """Command-line parsing behavior."""

    def test_defaults(self) -> None:
        """No arguments produce empty options."""
        options = CommandLine().parse([])
        assert options.vault is None
        assert options.debug is False

    def test_vault(self) -> None:
        """A vault path is parsed as a path."""
        options = CommandLine().parse(["--vault", "/tmp/wiki"])
        assert options.vault == pathlib.Path("/tmp/wiki")

    def test_debug(self) -> None:
        """The debug flag is recognized."""
        assert CommandLine().parse(["--debug"]).debug is True

    def test_version(self, capsys: pytest.CaptureFixture[str]) -> None:
        """Version output uses the application name and version."""
        with pytest.raises(SystemExit) as exit_info:
            CommandLine().parse(["--version"])
        assert exit_info.value.code == 0
        assert capsys.readouterr().out == f"cartapacio {__about__.__version__}\n"

    def test_help(self, capsys: pytest.CaptureFixture[str]) -> None:
        """Help lists the program and the available options."""
        with pytest.raises(SystemExit) as exit_info:
            CommandLine().parse(["--help"])
        assert exit_info.value.code == 0
        output = capsys.readouterr().out
        assert "usage: cartapacio" in output
        assert "--version" in output
        assert "--vault" in output
        assert "--debug" in output

    def test_unknown_option(self, capsys: pytest.CaptureFixture[str]) -> None:
        """Unknown options are rejected with a usage error."""
        with pytest.raises(SystemExit) as exit_info:
            CommandLine().parse(["--unknown"])
        assert exit_info.value.code != 0
        assert "unrecognized arguments: --unknown" in capsys.readouterr().err
