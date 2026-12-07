# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Write documents without exposing partially written files."""

from __future__ import annotations

import contextlib
import os
import stat
import tempfile
from pathlib import Path


class AtomicWriter:
    """Replace files atomically and clean up after failures."""

    @staticmethod
    def atomic_write_text(
        path: Path,
        text: str,
        *,
        encoding: str = "utf-8",
    ) -> None:
        """Replace path with text, leaving the old file on failure."""
        mode = stat.S_IMODE(path.stat().st_mode) if path.exists() else None
        descriptor, temporary_name = tempfile.mkstemp(
            dir=path.parent,
            prefix=f".{path.name}.",
            suffix=".tmp",
        )
        temporary = Path(temporary_name)
        try:
            with os.fdopen(descriptor, "w", encoding=encoding, newline="") as handle:
                handle.write(text)
                handle.flush()
                os.fsync(handle.fileno())
            if mode is not None:
                os.chmod(temporary, mode)
            os.replace(temporary, path)
        except BaseException:
            with contextlib.suppress(OSError):
                temporary.unlink(missing_ok=True)
            raise
