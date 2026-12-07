# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the application settings seam."""

import pytest

from cartapacio import app as app_module
from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.settings import CartapacioSettings


class FakeSettings(CartapacioSettings):
    """Settings double that never opens a GSettings handle."""

    def __init__(self) -> None:
        """Skip opening a real schema."""


class TestApplicationSettings:
    """The application opens settings only when they are needed."""

    def test_settings_open_lazily(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Accessing settings constructs the adapter on first use."""
        monkeypatch.setattr(app_module, "CartapacioSettings", FakeSettings)
        application = CartapacioApplication(
            CommandOptions(),
            application_id="io.github.knkillname.CartapacioUnit",
        )
        assert isinstance(application.settings, FakeSettings)

    def test_injected_settings_are_reused(self) -> None:
        """An injected handle is returned without opening another one."""
        settings = FakeSettings()
        application = CartapacioApplication(
            CommandOptions(),
            application_id="io.github.knkillname.CartapacioUnitInjected",
            settings=settings,
        )
        assert application.settings is settings
