# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the search debug command."""

import pathlib

import pytest

from cartapacio.debug import DebugCommand
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.integration


class TestSearchCommand:
    """The search command rebuilds the index and prints results."""

    def test_prints_a_match(
        self,
        tmp_path: pathlib.Path,
        monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A body match prints the slug, title, and snippet."""
        monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path))
        status = DebugCommand().run(
            [
                "search",
                "--vault",
                str(FixtureVaults.path("basic")),
                "--query",
                "Welcome",
            ],
        )
        captured = capsys.readouterr()
        assert status == 0
        assert "Home: Home" in captured.out
        assert "Welcome to the fixture wiki." in captured.out

    def test_prints_nothing_without_matches(
        self,
        tmp_path: pathlib.Path,
        monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A query with no results prints no result lines."""
        monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path))
        status = DebugCommand().run(
            [
                "search",
                "--vault",
                str(FixtureVaults.path("basic")),
                "--query",
                "zzzznotfound",
            ],
        )
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == ""

    def test_rejects_a_missing_vault(
        self,
        tmp_path: pathlib.Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A missing vault exits non-zero."""
        status = DebugCommand().run(
            [
                "search",
                "--vault",
                str(tmp_path / "missing"),
                "--query",
                "anything",
            ],
        )
        captured = capsys.readouterr()
        assert status == 1
        assert "not a directory" in captured.err
