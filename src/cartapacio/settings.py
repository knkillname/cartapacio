# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Persistent settings for the Cartapacio shell."""

from enum import StrEnum

from cartapacio import __about__
from cartapacio.bindings import Gio


class Appearance(StrEnum):
    """Supported colour-scheme preferences."""

    FOLLOW_SYSTEM = "follow-system"
    LIGHT = "light"
    DARK = "dark"


class CartapacioSettings:
    """Typed access to the application's GSettings schema."""

    SCHEMA_ID = __about__.APPLICATION_ID

    def __init__(self, settings: Gio.Settings | None = None) -> None:
        """Use the given handle or open the application schema."""
        self._settings = settings if settings is not None else Gio.Settings.new(self.SCHEMA_ID)

    @property
    def width(self) -> int:
        """Return the stored window width."""
        return self._settings.get_int("window-width")

    @property
    def height(self) -> int:
        """Return the stored window height."""
        return self._settings.get_int("window-height")

    @property
    def maximized(self) -> bool:
        """Return whether the stored window is maximized."""
        return self._settings.get_boolean("window-maximized")

    @property
    def appearance(self) -> Appearance:
        """Return the stored appearance preference."""
        return Appearance(self._settings.get_string("appearance"))

    @appearance.setter
    def appearance(self, value: Appearance) -> None:
        """Store the appearance preference."""
        self._settings.set_string("appearance", value.value)

    @property
    def last_vault(self) -> str:
        """Return the stored vault path."""
        return self._settings.get_string("last-vault")

    @last_vault.setter
    def last_vault(self, value: str) -> None:
        """Store the vault path."""
        self._settings.set_string("last-vault", value)

    @property
    def expanded_sections(self) -> list[str]:
        """Return the persisted expanded section paths."""
        return list(self._settings.get_strv("expanded-sections"))

    @expanded_sections.setter
    def expanded_sections(self, value: list[str]) -> None:
        """Store the expanded section paths."""
        self._settings.set_strv("expanded-sections", value)

    def set_window_state(
        self,
        width: int,
        height: int,
        *,
        maximized: bool,
    ) -> None:
        """Store the window size and maximized state.

        A maximized window keeps the previous unmaximized size so restoring
        later does not reuse the screen dimensions.
        """
        if not maximized:
            self._settings.set_int("window-width", width)
            self._settings.set_int("window-height", height)
        self._settings.set_boolean("window-maximized", maximized)
