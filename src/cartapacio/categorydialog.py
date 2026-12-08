# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Browse categories and the pages that belong to them."""

from __future__ import annotations

from typing import TYPE_CHECKING

from cartapacio.bindings import Adw, Gtk
from cartapacio.domain.pages.slug import Slug

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

    from cartapacio.domain.pages.categories import Category


class CategoryBrowserDialog(Adw.Dialog):
    """List categories and open the pages in one category."""

    def __init__(
        self,
        categories: Sequence[Category],
        on_open: Callable[[Slug], None],
        *,
        initial: str | None = None,
    ) -> None:
        """Build the browser from a snapshot of the category index."""
        super().__init__(title="Categories")
        self.set_content_width(520)
        self.set_content_height(560)
        self._categories = tuple(categories)
        self._by_key = {category.key: category for category in self._categories}
        self._on_open = on_open
        self._category_rows: dict[str, Adw.ActionRow] = {}
        self._page_rows: dict[str, Adw.ActionRow] = {}
        self._visible_category: str | None = None
        self._stack = Gtk.Stack()
        self._list = self._build_category_list()
        self._pages = self._build_page_panel()
        self._stack.add_named(self._list, "list")
        self._stack.add_named(self._pages, "pages")
        empty = Adw.StatusPage(
            icon_name="tag-symbolic",
            title="No Categories",
            description="Add categories to a page's front matter to see them here.",
        )
        self._stack.add_named(empty, "empty")
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        self._back = Gtk.Button(icon_name="go-previous-symbolic")
        self._back.set_tooltip_text("All Categories")
        self._back.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["All Categories"],
        )
        self._back.connect("clicked", self._on_back)
        self._back.set_visible(False)
        header.pack_start(self._back)
        close = Gtk.Button(label="Close")
        close.connect("clicked", self._on_close)
        header.pack_end(close)
        toolbar.add_top_bar(header)
        toolbar.set_content(self._stack)
        self.set_child(toolbar)
        if initial is not None and initial in self._by_key:
            self._show_category(initial)
        else:
            self._show_list()

    @property
    def category_rows(self) -> dict[str, Adw.ActionRow]:
        """Return category rows keyed by normalized key."""
        return self._category_rows

    @property
    def page_rows(self) -> dict[str, Adw.ActionRow]:
        """Return page rows keyed by slug for the visible category."""
        return self._page_rows

    @property
    def visible_category(self) -> str | None:
        """Return the normalized key of the category being shown."""
        return self._visible_category

    @property
    def stack(self) -> Gtk.Stack:
        """Return the list and page panel stack."""
        return self._stack

    @property
    def back_button(self) -> Gtk.Button:
        """Return the button that returns to the category list."""
        return self._back

    def _build_category_list(self) -> Gtk.Widget:
        """Return the scrollable category list."""
        self._list_box = Gtk.ListBox()
        self._list_box.add_css_class("boxed-list")
        self._list_box.set_selection_mode(Gtk.SelectionMode.NONE)
        self._list_box.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Categories"],
        )
        for category in self._categories:
            row = Adw.ActionRow(title=category.name)
            row.set_subtitle(self._count_label(category.count))
            row.set_name(category.key)
            row.set_activatable(True)
            row.add_suffix(Gtk.Image.new_from_icon_name("go-next-symbolic"))
            row.connect("activated", self._on_category_row)
            self._category_rows[category.key] = row
            self._list_box.append(row)
        clamp = Adw.Clamp()
        clamp.set_child(self._list_box)
        clamp.set_margin_top(18)
        clamp.set_margin_bottom(18)
        clamp.set_margin_start(18)
        clamp.set_margin_end(18)
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(clamp)
        return scrolled

    def _build_page_panel(self) -> Gtk.Widget:
        """Return the per-category page panel."""
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        box.set_margin_top(18)
        box.set_margin_bottom(18)
        box.set_margin_start(18)
        box.set_margin_end(18)
        self._page_title = Gtk.Label(xalign=0)
        self._page_title.add_css_class("title-2")
        self._page_title.set_wrap(True)
        box.append(self._page_title)
        self._page_list = Gtk.ListBox()
        self._page_list.add_css_class("boxed-list")
        self._page_list.set_selection_mode(Gtk.SelectionMode.NONE)
        self._page_list.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Pages in category"],
        )
        box.append(self._page_list)
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(box)
        return scrolled

    def _show_list(self) -> None:
        """Show the category list or the explicit empty state."""
        self._visible_category = None
        self._back.set_visible(False)
        self._stack.set_visible_child_name("list" if self._categories else "empty")

    def _show_category(self, key: str) -> None:
        """Fill the page list for one category and show it."""
        category = self._by_key.get(key)
        if category is None:
            return
        self._visible_category = key
        self._back.set_visible(True)
        self._page_title.set_text(category.name)
        self._page_list.remove_all()
        self._page_rows.clear()
        for slug in category.pages:
            row = Adw.ActionRow(title=slug.display_name.text)
            row.set_subtitle(slug.text)
            row.set_name(slug.text)
            row.set_activatable(True)
            row.add_prefix(Gtk.Image.new_from_icon_name("text-x-generic-symbolic"))
            row.connect("activated", self._on_page_row)
            self._page_rows[slug.text] = row
            self._page_list.append(row)
        self._stack.set_visible_child_name("pages")

    def _on_category_row(self, row: Adw.ActionRow) -> None:
        """Open the page list for the selected category."""
        self._show_category(row.get_name())

    def _on_page_row(self, row: Adw.ActionRow) -> None:
        """Open the selected page through the application."""
        self._on_open(Slug(row.get_name()))
        self.close()

    def _on_back(self, _button: Gtk.Button) -> None:
        """Return to the category list."""
        self._show_list()

    def _on_close(self, _button: Gtk.Button) -> None:
        """Close the dialog."""
        self.close()

    @staticmethod
    def _count_label(count: int) -> str:
        """Return a singular or plural page count label."""
        return "1 page" if count == 1 else f"{count} pages"
