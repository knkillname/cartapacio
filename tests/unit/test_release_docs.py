# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Contract tests for the signed-off release documentation."""

from __future__ import annotations

import pathlib
import re

from cartapacio import __about__

ROOT = pathlib.Path(__file__).resolve().parents[2]
CHECKLIST = ROOT / "docs" / "developer" / "release-checklist.md"
NOTES = ROOT / "docs" / "developer" / "release-notes-0.1.0.md"


class TestReleaseChecklist:
    """The release checklist is complete and signed off."""

    def test_checklist_exists(self) -> None:
        """The checklist is checked in."""
        assert CHECKLIST.is_file()

    def test_checklist_names_version_and_signer(self) -> None:
        """The checklist records the release identity and signer."""
        text = CHECKLIST.read_text(encoding="utf-8")
        assert f"**Release:** {__about__.__version__}" in text
        assert "**Signer:** Mario Abarca <knkillname@gmail.com>" in text
        assert "**Date:** 2026-12-07" in text

    def test_checklist_has_no_open_items(self) -> None:
        """Every checklist item is checked or explicitly waived."""
        text = CHECKLIST.read_text(encoding="utf-8")
        assert "- [ ]" not in text
        assert "- [x] **Waived:**" in text

    def test_checklist_covers_every_gate(self) -> None:
        """The required HIG, accessibility, adaptive, and release areas exist."""
        text = CHECKLIST.read_text(encoding="utf-8")
        headings = {line.split(maxsplit=2)[2] for line in text.splitlines() if line.startswith("## ")}
        for heading in (
            "HIG gate",
            "Accessibility",
            "Adaptive layout",
            "Feedback, dialogs, and menus",
            "Package and verification",
            "Security model and known limitations",
            "Sign-off",
        ):
            assert heading in headings

    def test_checklist_records_checksum_and_commands(self) -> None:
        """The checklist records a SHA256 and the verification commands."""
        text = CHECKLIST.read_text(encoding="utf-8")
        match = re.search(r"\*\*SHA256:\*\* `([0-9a-f]{64})`", text)
        assert match is not None
        for command in ("hatch check", "hatch test --cover", "hatch run ci", "hatch run perf"):
            assert command in text


class TestReleaseNotes:
    """The release notes describe the release, security, and limitations."""

    def test_notes_exist_and_name_version(self) -> None:
        """The notes exist and carry the current version."""
        assert NOTES.is_file()
        text = NOTES.read_text(encoding="utf-8")
        heading = text.splitlines()[0]
        assert heading.startswith("# ")
        assert f"Cartapacio {__about__.__version__}" in heading

    def test_notes_document_security_model(self) -> None:
        """The WebKit security model is explicit."""
        text = NOTES.read_text(encoding="utf-8")
        for term in (
            "JavaScript",
            "Content-Security-Policy",
            "default-src 'none'",
            "read-only",
        ):
            assert term in text

    def test_notes_document_limitations_and_install(self) -> None:
        """Known limitations and the native install command are present."""
        text = NOTES.read_text(encoding="utf-8")
        assert "Known limitations" in text
        assert "sudo apt install ./dist/cartapacio_" in text
        assert "English-only" in text
        assert "Undo is session-scoped" in text

    def test_readme_links_release_documentation(self) -> None:
        """The README points at the moved release documents."""
        text = (ROOT / "README.md").read_text(encoding="utf-8")
        assert "docs/developer/release-notes-0.1.0.md" in text
        assert "docs/developer/release-checklist.md" in text
