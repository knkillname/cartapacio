# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
# ruff: noqa: INP001, T201
"""Export the scalable application icon to the hicolor PNG sizes."""

from __future__ import annotations

import pathlib

import gi

gi.require_version("GdkPixbuf", "2.0")

from gi.repository import GdkPixbuf  # noqa: E402

APPLICATION_ID = "io.github.knkillname.Cartapacio"
SIZES = (32, 64, 128, 256)
ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "icons" / "hicolor" / "scalable" / "apps" / f"{APPLICATION_ID}.svg"


def main() -> None:
    """Render every hicolor size from the scalable icon."""
    for size in SIZES:
        destination = ROOT / "data" / "icons" / "hicolor" / f"{size}x{size}" / "apps" / f"{APPLICATION_ID}.png"
        destination.parent.mkdir(parents=True, exist_ok=True)
        pixbuf = GdkPixbuf.Pixbuf.new_from_file_at_size(
            str(SOURCE),
            size,
            size,
        )
        pixbuf.savev(str(destination), "png", [], [])
        print(destination.relative_to(ROOT))


if __name__ == "__main__":
    main()
