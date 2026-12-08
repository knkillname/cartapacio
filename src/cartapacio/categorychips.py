# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Reusable clickable category chips."""

from __future__ import annotations

from typing import TYPE_CHECKING

from cartapacio.bindings import Gtk

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence


class CategoryChips(Gtk.Box):
    """A horizontal row of category buttons."""

    def __init__(self, on_activate: Callable[[str], None]) -> None:
        """Create an empty chip row with one activation callback."""
        super().__init__(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        self._on_activate = on_activate
        self._buttons: list[Gtk.Button] = []
        self._names: list[str] = []
        self.set_visible(False)

    @property
    def buttons(self) -> tuple[Gtk.Button, ...]:
        """Return the current chip buttons."""
        return tuple(self._buttons)

    @property
    def category_names(self) -> tuple[str, ...]:
        """Return the names currently shown."""
        return tuple(self._names)

    def show_categories(self, names: Sequence[str]) -> None:
        """Replace the chips with the supplied category names."""
        self._clear()
        for name in names:
            button = Gtk.Button(label=name)
            button.add_css_class("pill")
            button.add_css_class("category-chip")
            button.set_tooltip_text(f"Show pages in {name}")
            button.update_property(
                [Gtk.AccessibleProperty.LABEL],
                [f"Show pages in {name}"],
            )
            button.connect("clicked", self._on_clicked, name)
            self._buttons.append(button)
            self._names.append(name)
            self.append(button)
        self.set_visible(bool(self._buttons))

    def _on_clicked(self, _button: Gtk.Button, name: str) -> None:
        """Forward a chip activation."""
        self._on_activate(name)

    def _clear(self) -> None:
        """Remove every chip from the row."""
        child = self.get_first_child()
        while child is not None:
            following = child.get_next_sibling()
            self.remove(child)
            child = following
        self._buttons.clear()
        self._names.clear()
