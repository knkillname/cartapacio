# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Sphinx configuration for the Cartapacio documentation."""

# ruff: noqa: INP001

from __future__ import annotations

import pathlib
import re

ABOUT = pathlib.Path(__file__).resolve().parents[1] / "src" / "cartapacio" / "__about__.py"
VERSION = re.search(
    r'^__version__ = "(?P<version>[^"]+)"$',
    ABOUT.read_text(encoding="utf-8"),
    re.MULTILINE,
)
if VERSION is None:
    message = f"Cannot read the version from {ABOUT}"
    raise RuntimeError(message)

project = "Cartapacio"
author = "Mario Abarca"
copyright = "2026-present, Mario Abarca"  # noqa: A001
release = VERSION.group("version")
version = release

extensions = [
    "myst_parser",
    "sphinxcontrib.mermaid",
]
source_suffix = {".md": "markdown"}
master_doc = "index"
exclude_patterns = ["_build"]
myst_enable_extensions = ["colon_fence", "deflist", "tasklist"]
myst_heading_anchors = 3
mermaid_output_format = "raw"
html_theme = "furo"
html_title = f"Cartapacio {release} documentation"
html_logo = "../data/icons/hicolor/128x128/apps/io.github.knkillname.Cartapacio.png"
html_favicon = "../data/icons/hicolor/32x32/apps/io.github.knkillname.Cartapacio.png"
html_theme_options = {
    "sidebar_hide_name": False,
    "navigation_with_keys": True,
    "light_css_variables": {
        "color-brand-primary": "#1c71d8",
        "color-brand-content": "#1a5fb4",
    },
    "dark_css_variables": {
        "color-brand-primary": "#78aeed",
        "color-brand-content": "#99c1f1",
    },
}
