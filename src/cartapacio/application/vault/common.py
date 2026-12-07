# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Shared result types for vault operations."""

from __future__ import annotations

from dataclasses import dataclass


class CollisionError(ValueError):
    """A destination already exists and namespaces must not merge."""


@dataclass(frozen=True, slots=True)
class OperationSummary:
    """What a rename or move changed."""

    pages_moved: int = 0
    """Number of page entries that changed slug."""

    files_moved: int = 0
    """Number of page files and assets moved."""

    links_updated: int = 0
    """Number of destinations rewritten."""

    unmanaged_links: int = 0
    """Number of raw HTML links left untouched."""

    unmanaged_details: tuple[str, ...] = ()
    """Human-readable descriptions of unmanaged raw HTML links."""
