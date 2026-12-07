# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the typed settings adapter."""

from collections.abc import Iterator

import pytest

from cartapacio.settings import Appearance, CartapacioSettings
from tests.support.settings import MemorySettingsFactory


@pytest.fixture(name="factory")
def factory_fixture() -> Iterator[MemorySettingsFactory]:
    """Provide an isolated settings factory and clean it up."""
    factory = MemorySettingsFactory()
    try:
        yield factory
    finally:
        factory.close()


class TestCartapacioSettings:
    """Defaults and round-trips for every stored setting."""

    def test_defaults(self, factory: MemorySettingsFactory) -> None:
        """A fresh schema exposes the documented defaults."""
        settings = factory.create()
        assert settings.width == 1100
        assert settings.height == 720
        assert settings.maximized is False
        assert settings.appearance is Appearance.FOLLOW_SYSTEM
        assert settings.last_vault == ""

    @pytest.mark.parametrize("appearance", tuple(Appearance))
    def test_appearance_round_trip(
        self,
        factory: MemorySettingsFactory,
        appearance: Appearance,
    ) -> None:
        """Each appearance preference survives a write and read."""
        settings: CartapacioSettings = factory.create()
        settings.appearance = appearance
        assert settings.appearance is appearance

    def test_last_vault_round_trip(self, factory: MemorySettingsFactory) -> None:
        """The vault path survives a write and read."""
        settings = factory.create()
        settings.last_vault = "/tmp/wiki"
        assert settings.last_vault == "/tmp/wiki"

    def test_window_state_round_trip(self, factory: MemorySettingsFactory) -> None:
        """A normal window stores its size and maximized state."""
        settings = factory.create()
        settings.set_window_state(900, 600, maximized=False)
        assert settings.width == 900
        assert settings.height == 600
        assert settings.maximized is False

    def test_maximized_window_keeps_size(
        self,
        factory: MemorySettingsFactory,
    ) -> None:
        """A maximized window stores only its flag."""
        settings = factory.create()
        settings.set_window_state(900, 600, maximized=False)
        settings.set_window_state(1920, 1080, maximized=True)
        assert settings.width == 900
        assert settings.height == 600
        assert settings.maximized is True
