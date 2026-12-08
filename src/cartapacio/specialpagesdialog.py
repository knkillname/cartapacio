# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""One surface for wiki-wide discovery views."""

from __future__ import annotations

from typing import TYPE_CHECKING

from gi.repository import GLib

from cartapacio.bindings import Adw, Gtk
from cartapacio.domain.pages.slug import Slug

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

    from cartapacio.domain.pages.categories import Category
    from cartapacio.domain.pages.special import SpecialPages

_VIEWS = (
    ("all", "All pages"),
    ("categories", "Categories"),
    ("wanted", "Wanted pages"),
    ("orphaned", "Orphaned pages"),
    ("random", "Random page"),
)
"""Stable view keys and their labels."""


class SpecialPagesDialog(Adw.Dialog):
    """List wiki-wide discovery views without writing vault files."""

    def __init__(
        self,
        snapshot: SpecialPages,
        on_open: Callable[[Slug], None],
        on_category: Callable[[str], None],
        *,
        refresh: Callable[[], SpecialPages | None] | None = None,
        on_wanted: Callable[[str], bool] | None = None,
    ) -> None:
        """Build the dialog from one snapshot."""
        super().__init__(title="Special Pages")
        self.set_content_width(600)
        self.set_content_height(620)
        self._snapshot = snapshot
        self._on_open = on_open
        self._on_category = on_category
        self._on_wanted = on_wanted
        self._refresh = refresh
        self._view_keys = [key for key, _label in _VIEWS]
        self._selected_key = "all"
        self._counts: dict[str, int] = {}
        self._random_slug = snapshot.random_page()
        self._all_rows: dict[str, Adw.ActionRow] = {}
        self._category_rows: dict[str, Adw.ActionRow] = {}
        self._wanted_rows: dict[str, Adw.ActionRow] = {}
        self._orphaned_rows: dict[str, Adw.ActionRow] = {}
        self._view_stack = Gtk.Stack()
        self._loading_page = self._build_loading()
        self._stale_banner = Adw.Banner(
            title="The vault changed. Refresh to update these lists.",
        )
        self._stale_banner.set_button_label("Refresh")
        self._stale_banner.connect("button-clicked", self._on_refresh_clicked)
        self._stale_banner.set_revealed(False)
        self._dropdown = Gtk.DropDown(model=Gtk.StringList.new([]))
        self._dropdown.set_enable_search(False)
        self._dropdown.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Special page view"],
        )
        self._refresh_button = Gtk.Button(icon_name="view-refresh-symbolic")
        self._refresh_button.set_tooltip_text("Refresh Special Pages")
        self._refresh_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Refresh Special Pages"],
        )
        self._refresh_button.set_sensitive(refresh is not None)
        self._refresh_button.connect("clicked", self._on_refresh_clicked)
        self._dropdown_handler = self._dropdown.connect(
            "notify::selected",
            self._on_view_changed,
        )
        self._build_layout()
        self._rebuild_views()
        self._populate_dropdown()

    @property
    def snapshot(self) -> SpecialPages:
        """Return the snapshot currently displayed."""
        return self._snapshot

    @property
    def stack(self) -> Gtk.Stack:
        """Return the view stack."""
        return self._view_stack

    @property
    def view_dropdown(self) -> Gtk.DropDown:
        """Return the view selector."""
        return self._dropdown

    @property
    def stale_banner(self) -> Adw.Banner:
        """Return the stale-index banner."""
        return self._stale_banner

    @property
    def loading_page(self) -> Adw.StatusPage:
        """Return the loading state page."""
        return self._loading_page

    @property
    def refresh_button(self) -> Gtk.Button:
        """Return the refresh button."""
        return self._refresh_button

    @property
    def counts(self) -> dict[str, int]:
        """Return row counts keyed by view."""
        return dict(self._counts)

    @property
    def random_page(self) -> Slug | None:
        """Return the currently selected random page."""
        return self._random_slug

    @property
    def all_rows(self) -> dict[str, Adw.ActionRow]:
        """Return the All pages rows keyed by slug."""
        return self._all_rows

    @property
    def category_rows(self) -> dict[str, Adw.ActionRow]:
        """Return the Categories rows keyed by normalized key."""
        return self._category_rows

    @property
    def wanted_rows(self) -> dict[str, Adw.ActionRow]:
        """Return the Wanted pages rows keyed by path."""
        return self._wanted_rows

    @property
    def orphaned_rows(self) -> dict[str, Adw.ActionRow]:
        """Return the Orphaned pages rows keyed by slug."""
        return self._orphaned_rows

    def mark_stale(self) -> None:
        """Show the stale warning when a refresh callback is available."""
        if self._refresh is not None:
            self._stale_banner.set_revealed(True)

    def refresh(self) -> None:
        """Show the loading state and rebuild from the current indexes."""
        if self._refresh is None:
            return
        self._view_stack.set_visible_child_name("loading")
        GLib.idle_add(self._apply_refresh)

    def update(self, snapshot: SpecialPages) -> None:
        """Replace the snapshot and rebuild every view."""
        self._snapshot = snapshot
        if self._random_slug not in snapshot.all_pages:
            self._random_slug = snapshot.random_page()
        self._rebuild_views()
        self._populate_dropdown()

    def _build_layout(self) -> None:
        """Assemble the header, controls, banner, and view stack."""
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        close = Gtk.Button(label="Close")
        close.connect("clicked", self._on_close)
        header.pack_end(close)
        toolbar.add_top_bar(header)
        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        content.set_margin_top(12)
        content.set_margin_bottom(12)
        content.set_margin_start(18)
        content.set_margin_end(18)
        controls = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        label = Gtk.Label(label="View")
        label.add_css_class("dim-label")
        controls.append(label)
        controls.append(self._dropdown)
        controls.append(self._refresh_button)
        content.append(controls)
        content.append(self._stale_banner)
        content.append(self._view_stack)
        toolbar.set_content(content)
        self.set_child(toolbar)

    def _build_loading(self) -> Adw.StatusPage:
        """Return the loading status page."""
        page = Adw.StatusPage(
            title="Loading…",
            description="Rebuilding special pages.",
        )
        spinner = Gtk.Spinner()
        spinner.set_size_request(32, 32)
        spinner.start()
        page.set_child(spinner)
        return page

    def _rebuild_views(self) -> None:
        """Rebuild every view and keep the selected view."""
        selected = self._selected_key
        child = self._view_stack.get_first_child()
        while child is not None:
            following = child.get_next_sibling()
            self._view_stack.remove(child)
            child = following
        self._all_rows = {}
        self._category_rows = {}
        self._wanted_rows = {}
        self._orphaned_rows = {}
        self._view_stack.add_named(self._loading_page, "loading")
        self._add_view("all", self._build_all_view())
        self._add_view("categories", self._build_categories_view())
        self._add_view("wanted", self._build_wanted_view())
        self._add_view("orphaned", self._build_orphaned_view())
        self._add_view("random", self._build_random_view())
        self._selected_key = selected
        self._view_stack.set_visible_child_name(selected)

    def _add_view(self, key: str, view: Gtk.Widget) -> None:
        """Add one named view to the stack."""
        self._view_stack.add_named(view, key)

    def _build_all_view(self) -> Gtk.Widget:
        """Return the All pages list."""
        rows: list[Adw.ActionRow] = []
        for slug in self._snapshot.all_pages:
            row = self._page_row(slug)
            self._all_rows[slug.text] = row
            rows.append(row)
        return self._list_view(
            rows,
            "All Pages",
            "No Pages",
            "Open or create a page to see it here.",
        )

    def _build_categories_view(self) -> Gtk.Widget:
        """Return the Categories list."""
        rows: list[Adw.ActionRow] = []
        for category in self._snapshot.categories:
            row = self._category_row(category)
            self._category_rows[category.key] = row
            rows.append(row)
        return self._list_view(
            rows,
            "Categories",
            "No Categories",
            "Add categories to a page's front matter to see them here.",
        )

    def _build_wanted_view(self) -> Gtk.Widget:
        """Return the Wanted pages list."""
        rows: list[Adw.ActionRow] = []
        for wanted in self._snapshot.wanted_pages:
            row = self._wanted_row(wanted.path, wanted.sources)
            self._wanted_rows[wanted.path] = row
            rows.append(row)
        return self._list_view(
            rows,
            "Wanted Pages",
            "No Wanted Pages",
            "Every internal link points to an existing page.",
        )

    def _build_orphaned_view(self) -> Gtk.Widget:
        """Return the Orphaned pages list."""
        rows: list[Adw.ActionRow] = []
        for slug in self._snapshot.orphaned_pages:
            row = self._page_row(slug)
            self._orphaned_rows[slug.text] = row
            rows.append(row)
        return self._list_view(
            rows,
            "Orphaned Pages",
            "No Orphaned Pages",
            "Every page has at least one inbound link.",
        )

    def _build_random_view(self) -> Gtk.Widget:
        """Return the Random page view."""
        slug = self._random_slug
        if slug is None:
            return Adw.StatusPage(
                icon_name="media-playlist-shuffle-symbolic",
                title="No Pages",
                description="Open or create a page to choose one at random.",
            )
        status = Adw.StatusPage(
            icon_name="media-playlist-shuffle-symbolic",
            title=slug.display_name.text,
            description=slug.text,
        )
        buttons = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        buttons.set_halign(Gtk.Align.CENTER)
        open_button = Gtk.Button(label="Open Page")
        open_button.add_css_class("suggested-action")
        open_button.connect("clicked", self._on_open_random)
        again = Gtk.Button(label="Pick Another")
        again.connect("clicked", self._on_pick_another)
        buttons.append(open_button)
        buttons.append(again)
        status.set_child(buttons)
        return status

    def _list_view(
        self,
        rows: Sequence[Adw.ActionRow],
        label: str,
        empty_title: str,
        empty_description: str,
    ) -> Gtk.Widget:
        """Return a list or an explicit empty state."""
        listing = Gtk.ListBox()
        listing.add_css_class("boxed-list")
        listing.set_selection_mode(Gtk.SelectionMode.NONE)
        listing.update_property([Gtk.AccessibleProperty.LABEL], [label])
        for row in rows:
            listing.append(row)
        clamp = Adw.Clamp()
        clamp.set_child(listing)
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(clamp)
        stack = Gtk.Stack()
        stack.add_named(scrolled, "list")
        stack.add_named(
            Adw.StatusPage(
                icon_name="view-list-symbolic",
                title=empty_title,
                description=empty_description,
            ),
            "empty",
        )
        stack.set_visible_child_name("list" if rows else "empty")
        return stack

    def _page_row(self, slug: Slug) -> Adw.ActionRow:
        """Return an activatable page row."""
        row = Adw.ActionRow(title=slug.display_name.text)
        row.set_subtitle(slug.text)
        row.set_name(slug.text)
        row.set_activatable(True)
        row.add_prefix(Gtk.Image.new_from_icon_name("text-x-generic-symbolic"))
        row.add_suffix(Gtk.Image.new_from_icon_name("go-next-symbolic"))
        row.connect("activated", self._on_page_row)
        return row

    def _wanted_row(
        self,
        path: str,
        sources: Sequence[Slug],
    ) -> Adw.ActionRow:
        """Return a wanted row, activatable when creation is available."""
        row = Adw.ActionRow(title=path)
        row.set_subtitle(self._sources_label(sources))
        row.set_name(path)
        if self._on_wanted is None:
            return row
        row.set_activatable(True)
        row.add_prefix(Gtk.Image.new_from_icon_name("list-add-symbolic"))
        row.add_suffix(Gtk.Image.new_from_icon_name("go-next-symbolic"))
        row.update_property(
            [Gtk.AccessibleProperty.DESCRIPTION],
            ["Activate to create this missing page"],
        )
        row.connect("activated", self._on_wanted_row)
        return row

    def _category_row(self, category: Category) -> Adw.ActionRow:
        """Return an activatable category row."""
        row = Adw.ActionRow(title=category.name)
        row.set_subtitle("1 page" if category.count == 1 else f"{category.count} pages")
        row.set_name(category.key)
        row.set_activatable(True)
        row.add_prefix(Gtk.Image.new_from_icon_name("tag-symbolic"))
        row.add_suffix(Gtk.Image.new_from_icon_name("go-next-symbolic"))
        row.connect("activated", self._on_category_row, category.name)
        return row

    @staticmethod
    def _sources_label(sources: Sequence[Slug]) -> str:
        """Return a readable list of pages that want a missing path."""
        names = ", ".join(slug.display_name.text for slug in sources)
        return f"Linked from: {names}"

    def _populate_dropdown(self) -> None:
        """Update dropdown labels and counts without changing the view."""
        self._counts = {
            "all": len(self._snapshot.all_pages),
            "categories": len(self._snapshot.categories),
            "wanted": len(self._snapshot.wanted_pages),
            "orphaned": len(self._snapshot.orphaned_pages),
            "random": 1 if self._snapshot.all_pages else 0,
        }
        labels = [f"{label} ({self._counts[key]})" for key, label in _VIEWS]
        selected = self._view_keys.index(self._selected_key)
        self._dropdown.handler_block(self._dropdown_handler)
        self._dropdown.set_model(Gtk.StringList.new(labels))
        self._dropdown.set_selected(selected)
        self._dropdown.handler_unblock(self._dropdown_handler)

    def _on_view_changed(self, _dropdown: Gtk.DropDown, _parameter: object) -> None:
        """Show the selected view."""
        selected = self._dropdown.get_selected()
        if 0 <= selected < len(self._view_keys):
            self._selected_key = self._view_keys[selected]
            self._view_stack.set_visible_child_name(self._selected_key)

    def _on_page_row(self, row: Adw.ActionRow) -> None:
        """Close the dialog and open the selected page."""
        self.close()
        self._on_open(Slug(row.get_name()))

    def _on_wanted_row(self, row: Adw.ActionRow) -> None:
        """Create the missing page for a wanted row."""
        if self._on_wanted is None:
            return
        if not self._on_wanted(row.get_name()):
            self.close()

    def _on_category_row(self, row: Adw.ActionRow, name: str) -> None:
        """Close the dialog and open the selected category."""
        del row
        self.close()
        self._on_category(name)

    def _on_open_random(self, _button: Gtk.Button) -> None:
        """Open the current random page."""
        if self._random_slug is None:
            return
        slug = self._random_slug
        self.close()
        self._on_open(slug)

    def _on_pick_another(self, _button: Gtk.Button) -> None:
        """Choose a new random page and rebuild the random view."""
        self._random_slug = self._snapshot.random_page()
        self._rebuild_views()

    def _on_refresh_clicked(self, _source: object) -> None:
        """Refresh from the window when the control is activated."""
        self.refresh()

    def _apply_refresh(self) -> bool:
        """Replace the snapshot after the loading state is visible."""
        if self._refresh is not None:
            snapshot = self._refresh()
            if snapshot is not None:
                self._snapshot = snapshot
                if self._random_slug not in snapshot.all_pages:
                    self._random_slug = snapshot.random_page()
                self._rebuild_views()
                self._populate_dropdown()
        self._stale_banner.set_revealed(False)
        return False

    def _on_close(self, _button: Gtk.Button) -> None:
        """Close the dialog."""
        self.close()
