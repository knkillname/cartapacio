# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI smoke test for launching with a checked-in fixture vault."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults


@pytest.mark.ui
class TestFixtureVault:
    """The shell accepts a fixture path and records it as the last vault."""

    _factory: MemorySettingsFactory

    def setup_method(self) -> None:
        """Create isolated settings for the test."""
        self._factory = MemorySettingsFactory()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._factory.close()

    def test_fixture_vault_path_is_recorded(self) -> None:
        """Launching with a fixture vault records the path and keeps the placeholder."""
        vault = FixtureVaults.path("basic")
        settings = self._factory.create()
        application = CartapacioApplication(
            CommandOptions(vault=vault),
            application_id=f"io.github.knkillname.CartapacioFixture{uuid.uuid4().hex}",
            settings=settings,
        )
        application.register(None)
        application.activate()
        try:
            assert settings.last_vault == str(vault)
            window = application.get_active_window()
            assert isinstance(window, CartapacioWindow)
            assert window.status_page.get_title() == "Cartapacio"
            assert window.status_page.get_description() == "Open a Wiki Folder to begin"
        finally:
            window = application.get_active_window()
            if window is not None:
                window.destroy()
            application.quit()
