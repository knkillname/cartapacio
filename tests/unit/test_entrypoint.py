# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the process entry point."""

import pathlib
import sys
import typing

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
