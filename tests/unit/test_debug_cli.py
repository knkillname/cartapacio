# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Tests for the developer scan command."""

from pathlib import Path

import pytest

from cartapacio.debug import DebugCommand
from cartapacio.domain.vault_tree import VaultTree
from cartapacio.infrastructure.filesystem_page_repository import (
    FileSystemPageRepository,
)
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class ScanError(OSError):
    """Raised by the test double when scanning fails."""

    def __init__(self) -> None:
        """Build the failure with its observable message."""
        super().__init__("scan failed")


class TestScanCommand:
    """The scan command renders a deterministic tree and reports."""

    def test_prints_the_tree_and_reports(
        self,
        vault: VaultBuilder,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """Sections, pages, assets, ignored files, and collisions are printed."""
        vault.add_section("Projects")
        vault.add_page("Projects/Roadmap")
        vault.add_page("Projects/roadmap")
        vault.add_page("Alpha")
        vault.add_page("Beta")
        vault.add_page("newer", schema_version=2)
        vault.add_page("w")
        vault.add_page("w/Child")
        vault.add_attachment("w", "pic.png")
        vault.add_raw("My Page.md", "# Invalid")
        vault.add_raw("missing.md", "# Missing")
        status = DebugCommand().run(["scan", "--vault", str(vault.root)])
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == (
            "Projects/\n"
            "  Roadmap\n"
            "  roadmap\n"
            "Alpha\n"
            "Beta\n"
            "newer (unsupported)\n"
            "w\n"
            "  Child\n"
            "  pic.png\n"
            "\n"
            "Ignored:\n"
            "  My Page.md: invalid-slug\n"
            "  missing.md: missing-header\n"
            "\n"
            "Collisions:\n"
            "  Projects/Roadmap <-> Projects/roadmap\n"
        )
        assert captured.err == ""

    def test_prints_an_empty_vault(
        self,
        vault: VaultBuilder,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """An empty vault prints one blank line and no reports."""
        status = DebugCommand().run(["scan", "--vault", str(vault.root)])
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == "\n"
        assert captured.err == ""

    def test_reports_a_scan_oserror(
        self,
        vault: VaultBuilder,
        monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """An unexpected scan failure is reported as an error."""

        def fail(_self: FileSystemPageRepository) -> VaultTree:
            raise ScanError

        monkeypatch.setattr(FileSystemPageRepository, "scan", fail)
        status = DebugCommand().run(["scan", "--vault", str(vault.root)])
        captured = capsys.readouterr()
        assert status == 1
        assert "scan failed" in captured.err

    def test_rejects_a_missing_vault(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A missing vault exits non-zero and prints an error."""
        missing = tmp_path / "missing"
        status = DebugCommand().run(["scan", "--vault", str(missing)])
        captured = capsys.readouterr()
        assert status == 1
        assert "not a directory" in captured.err
        assert captured.out == ""
