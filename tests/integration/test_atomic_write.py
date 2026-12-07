# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for atomic document saves."""

import os
import stat
from pathlib import Path

import pytest

from cartapacio.infrastructure.atomic_write import AtomicWriter

pytestmark = pytest.mark.integration


class ReplacementError(OSError):
    """Raised by the test double when replacement should fail."""


class TestAtomicWriter:
    """The writer replaces files without leaving partial content."""

    def test_creates_a_new_file(self, tmp_path: Path) -> None:
        """Saving to a missing path creates the document."""
        target = tmp_path / "page.md"
        AtomicWriter.atomic_write_text(target, "new content")
        assert target.read_text(encoding="utf-8") == "new content"

    def test_replaces_existing_content(self, tmp_path: Path) -> None:
        """Saving over a page replaces its text and removes the temporary file."""
        target = tmp_path / "page.md"
        target.write_text("old content", encoding="utf-8")
        AtomicWriter.atomic_write_text(target, "new content")
        assert target.read_text(encoding="utf-8") == "new content"
        assert [entry.name for entry in tmp_path.iterdir()] == ["page.md"]

    def test_keeps_crlf_line_endings(self, tmp_path: Path) -> None:
        """The writer does not translate platform line endings."""
        target = tmp_path / "page.md"
        AtomicWriter.atomic_write_text(target, "one\r\ntwo\r\n")
        assert target.read_bytes() == b"one\r\ntwo\r\n"

    def test_writes_the_temporary_file_beside_the_destination(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The temporary file lives in the same directory as the destination."""
        target = tmp_path / "page.md"
        sources: list[Path] = []
        original = os.replace

        def record(
            source: str | os.PathLike[str],
            destination: str | os.PathLike[str],
        ) -> None:
            sources.append(Path(source))
            original(source, destination)

        monkeypatch.setattr(os, "replace", record)
        AtomicWriter.atomic_write_text(target, "content")
        assert sources[0].parent == target.parent
        assert not sources[0].exists()

    def test_failure_leaves_the_destination_and_removes_the_temporary(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed replacement keeps the old page and cleans up the temporary file."""
        target = tmp_path / "page.md"
        target.write_text("old content", encoding="utf-8")

        def fail(
            _source: str | os.PathLike[str],
            _destination: str | os.PathLike[str],
        ) -> None:
            raise ReplacementError

        monkeypatch.setattr(os, "replace", fail)
        with pytest.raises(ReplacementError):
            AtomicWriter.atomic_write_text(target, "new content")
        assert target.read_text(encoding="utf-8") == "old content"
        assert list(tmp_path.iterdir()) == [target]

    def test_cleanup_failure_does_not_mask_the_save_error(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed cleanup preserves the original save exception."""
        target = tmp_path / "page.md"
        target.write_text("old content", encoding="utf-8")
        attempts: list[Path] = []

        def fail_replace(
            _source: str | os.PathLike[str],
            _destination: str | os.PathLike[str],
        ) -> None:
            raise ReplacementError

        def fail_unlink(self: Path, *, missing_ok: bool = False) -> None:
            del missing_ok
            attempts.append(self)
            raise OSError

        monkeypatch.setattr(os, "replace", fail_replace)
        monkeypatch.setattr(Path, "unlink", fail_unlink)
        with pytest.raises(ReplacementError):
            AtomicWriter.atomic_write_text(target, "new content")
        assert len(attempts) == 1
        assert target.read_text(encoding="utf-8") == "old content"

    def test_preserves_the_existing_file_mode(self, tmp_path: Path) -> None:
        """Replacing a page does not change its permission bits."""
        target = tmp_path / "page.md"
        target.write_text("old content", encoding="utf-8")
        target.chmod(0o640)
        AtomicWriter.atomic_write_text(target, "new content")
        assert stat.S_IMODE(target.stat().st_mode) == 0o640
