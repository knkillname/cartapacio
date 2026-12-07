# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the persisted appearance preference."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw
from cartapacio.cli import CommandOptions
from cartapacio.settings import Appearance, CartapacioSettings
from tests.support.settings import MemorySettingsFactory


class TestAppearance:
    """The stored preference drives the global Adwaita colour scheme."""

    _factory: MemorySettingsFactory

    def setup_method(self) -> None:
        """Create isolated settings for the test."""
        self._factory = MemorySettingsFactory()

    def teardown_method(self) -> None:
        """Reset the global colour scheme and remove the schema."""
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.DEFAULT)
        self._factory.close()

    @pytest.mark.parametrize(
        ("preference", "scheme"),
        [
            (Appearance.FOLLOW_SYSTEM, Adw.ColorScheme.DEFAULT),
            (Appearance.LIGHT, Adw.ColorScheme.FORCE_LIGHT),
            (Appearance.DARK, Adw.ColorScheme.FORCE_DARK),
        ],
    )
    def test_applies_preference(
        self,
        preference: Appearance,
        scheme: Adw.ColorScheme,
    ) -> None:
        """Each stored preference selects its Adwaita colour scheme."""
        settings = self._factory.create()
        settings.appearance = preference
        application = self._start(settings)
        try:
            assert Adw.StyleManager.get_default().get_color_scheme() == scheme
        finally:
            application.quit()

    def test_follows_system_by_default(self) -> None:
        """A fresh schema follows the system colour scheme."""
        application = self._start(self._factory.create())
        try:
            scheme = Adw.StyleManager.get_default().get_color_scheme()
            assert scheme == Adw.ColorScheme.DEFAULT
        finally:
            application.quit()

    @staticmethod
    def _start(settings: CartapacioSettings) -> CartapacioApplication:
        """Register an application with injected settings."""
        application = CartapacioApplication(
            CommandOptions(),
            application_id=f"io.github.knkillname.CartapacioAppearance{uuid.uuid4().hex}",
            settings=settings,
        )
        application.register(None)
        return application
