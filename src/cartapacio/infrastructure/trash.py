# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Move files to the desktop trash through Gio."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from pathlib import Path


class TrashService:
    """Move a path to the platform trash."""

    @staticmethod
    def trash(path: Path) -> None:
        """Move path to the trash or raise an OSError."""
        from gi.repository import Gio, GLib  # noqa: PLC0415

        file = Gio.File.new_for_path(str(path))
        try:
            file.trash(None)
        except GLib.Error as error:
            msg = f"could not move {path} to the trash"
            raise OSError(msg) from error
