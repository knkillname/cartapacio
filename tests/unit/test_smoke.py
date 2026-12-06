# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Smoke tests for the package scaffold."""

import cartapacio
from cartapacio import __about__


class TestPackage:
    """Smoke tests for package import and version metadata."""

    def test_import(self) -> None:
        """The package imports under its expected name."""
        assert cartapacio.__name__ == "cartapacio"

    def test_version(self) -> None:
        """The package exposes a non-empty version string."""
        assert __about__.__version__
