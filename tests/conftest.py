# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Shared pytest fixtures for the Cartapacio test suite."""

import pathlib
from collections.abc import Iterator

import pytest

from tests.support.vault import FixtureVaults, VaultBuilder


@pytest.fixture(name="vault")
def vault_fixture() -> Iterator[VaultBuilder]:
    """Provide a disposable vault and remove it after the test."""
    builder = VaultBuilder()
    try:
        yield builder
    finally:
        builder.close()


@pytest.fixture(name="fixture_vault")
def fixture_vault_fixture(tmp_path: pathlib.Path) -> pathlib.Path:
    """Copy the checked-in basic vault into a mutable temporary directory."""
    return FixtureVaults.copy("basic", tmp_path / "basic")
