# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the process entry point."""

import importlib
import pathlib
import sys
import tomllib
import typing

import pytest

from cartapacio import __main__ as module
from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.entrypoint import EntryPoint


class RecordingApplication(CartapacioApplication):
    """Application double that records construction and run arguments."""

    last_instance: "RecordingApplication | None" = None
    argv: list[str] | None = None

    def __init__(self, options: CommandOptions) -> None:
        """Record the constructed application."""
        super().__init__(options)
        RecordingApplication.last_instance = self

    @typing.override
    def run(self, argv: list[str] | None = None) -> int:
        """Record argv and return a sentinel status."""
        self.argv = argv
        return 7


class TestEntryPoint:
    """Entry-point wiring behavior."""

    def test_run_passes_options_and_returns_status(self) -> None:
        """Options reach the application and its status is returned."""
        status = EntryPoint(RecordingApplication).run(["--vault", "/tmp/wiki", "--debug"])
        application = RecordingApplication.last_instance
        assert status == 7
        assert application is not None
        assert application.options.vault == pathlib.Path("/tmp/wiki")
        assert application.options.debug is True
        assert application.argv == [sys.argv[0]]


class TestConsoleScript:
    """The installed ``cartapacio`` command resolves to runnable code."""

    def test_console_script_target_is_declared_and_callable(self) -> None:
        """Pyproject declares the console script and its target exists."""
        root = pathlib.Path(__file__).resolve().parents[2]
        project = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))
        target = project["project"]["scripts"]["cartapacio"]
        module_name, attribute = target.split(":", 1)
        module = importlib.import_module(module_name)
        resolved: object = module
        for part in attribute.split("."):
            resolved = getattr(resolved, part)
        assert callable(resolved)
        scripts = project["tool"]["hatch"]["envs"]["default"]["scripts"]
        assert scripts["cartapacio"] == "python -m cartapacio {args}"
        assert "examples/quixote" in scripts["example"]

    def test_module_main_delegates_to_the_entry_point(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The module main forwards arguments and returns the status."""
        recorded: list[list[str]] = []

        class FakeEntryPoint:
            def run(self, argv: list[str]) -> int:
                recorded.append(argv)
                return 5

        monkeypatch.setattr(module, "EntryPoint", FakeEntryPoint)
        monkeypatch.setattr(sys, "argv", ["cartapacio", "--debug"])
        assert module.CommandModule.main() == 5
        assert recorded == [["--debug"]]
