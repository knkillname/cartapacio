# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for persisted window state."""

import unittest.mock
import uuid

from cartapacio.app import CartapacioApplication
from cartapacio.cli import CommandOptions
from cartapacio.settings import CartapacioSettings
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory


class TestWindowState:
    """Window size and maximized state survive a relaunch."""

    _factory: MemorySettingsFactory

    def setup_method(self) -> None:
        """Create isolated settings for the test."""
        self._factory = MemorySettingsFactory()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._factory.close()

    def test_first_launch_uses_default_size(self) -> None:
        """A fresh schema opens the documented default window."""
        application = self._start(self._factory.create())
        try:
            window = self._window(application)
            assert window.get_default_size() == (1100, 720)
            assert not window.is_maximized()
        finally:
            self._stop(application)

    def test_restores_stored_size(self) -> None:
        """A stored size is applied on the next launch."""
        settings = self._factory.create()
        settings.set_window_state(900, 600, maximized=False)
        application = self._start(settings)
        try:
            window = self._window(application)
            assert window.get_default_size() == (900, 600)
            assert not window.is_maximized()
        finally:
            self._stop(application)

    def test_restores_maximized_state(self) -> None:
        """A stored maximized state is applied with its saved size."""
        settings = self._factory.create()
        settings.set_window_state(900, 600, maximized=False)
        settings.set_window_state(1280, 800, maximized=True)
        application = self._start(settings)
        try:
            window = self._window(application)
            assert window.is_maximized()
            assert window.get_default_size() == (900, 600)
        finally:
            self._stop(application)

    def test_saves_size_on_close(self) -> None:
        """Closing a normal window stores its current size."""
        settings = self._factory.create()
        application = self._start(settings)
        window = self._window(application)
        window.set_default_size(800, 500)
        window.close()
        assert settings.width == 800
        assert settings.height == 500
        assert settings.maximized is False

    def test_saves_current_size_on_close(self) -> None:
        """Closing a mapped window stores its current dimensions."""
        settings = self._factory.create()
        application = self._start(settings)
        window = self._window(application)
        with (
            unittest.mock.patch.object(window, "get_width", return_value=850),
            unittest.mock.patch.object(window, "get_height", return_value=640),
        ):
            window.close()
        assert settings.width == 850
        assert settings.height == 640
        assert settings.maximized is False

    def test_saves_maximized_flag_without_overwriting_size(self) -> None:
        """A maximized window stores only its flag."""
        settings = self._factory.create()
        settings.set_window_state(900, 600, maximized=False)
        settings.set_window_state(1280, 800, maximized=True)
        application = self._start(settings)
        window = self._window(application)
        assert window.is_maximized()
        window.close()
        assert settings.maximized is True
        assert settings.width == 900
        assert settings.height == 600

    def _start(self, settings: CartapacioSettings) -> CartapacioApplication:
        """Register and activate an application with injected settings."""
        application = CartapacioApplication(
            CommandOptions(),
            application_id=f"io.github.knkillname.CartapacioState{uuid.uuid4().hex}",
            settings=settings,
        )
        application.register(None)
        application.activate()
        return application

    @staticmethod
    def _window(application: CartapacioApplication) -> CartapacioWindow:
        """Return the active window as a CartapacioWindow."""
        window = application.get_active_window()
        assert isinstance(window, CartapacioWindow)
        return window

    @staticmethod
    def _stop(application: CartapacioApplication) -> None:
        """Destroy any window and quit the application."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()
