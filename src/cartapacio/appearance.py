# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Colour-scheme choices shared by app and vault settings."""

from enum import StrEnum


class Appearance(StrEnum):
    """Supported colour-scheme preferences."""

    FOLLOW_SYSTEM = "follow-system"
    LIGHT = "light"
    DARK = "dark"
