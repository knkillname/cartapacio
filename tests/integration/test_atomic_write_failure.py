# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for failed atomic page replacements."""

import os
from pathlib import Path

import pytest

from cartapacio.infrastructure.atomic import AtomicWriter

pytestmark = pytest.mark.integration


class ReplacementError(Exception):
    """Simulated replacement failure."""


class TestAtomicWriteFailure:
    """Failed replacements keep the old file and no temporary files."""

    def test_failed_replace_preserves_the_old_file(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """A failed os.replace leaves the original bytes and no partial file."""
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
