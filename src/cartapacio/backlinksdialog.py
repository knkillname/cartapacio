# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Show the pages that link to the current page."""

from __future__ import annotations

from typing import TYPE_CHECKING

from cartapacio.bindings import Adw, Gtk

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

    from cartapacio.domain.links.graph import Backlink
    from cartapacio.domain.pages.slug import Slug

_EMPTY_TITLE = "No Backlinks"
_EMPTY_DESCRIPTION = "No other page links here yet."


class BacklinksDialog(Adw.Dialog):
    """List inbound links with their text and source context."""

    def __init__(
        self,
        page_title: str,
        backlinks: Sequence[Backlink],
        on_open: Callable[[Slug], None],
        *,
        aliases: Sequence[str] = (),
    ) -> None:
        """Build the dialog for one page."""
        super().__init__(title="What Links Here")
        self.set_content_width(560)
        self.set_content_height(480)
        self._page_title = page_title
        self._backlinks = tuple(backlinks)
        self._aliases = tuple(aliases)
        self._on_open = on_open
        self._rows: list[Adw.ActionRow] = []
        self._sources: list[Slug] = []
        self._alias_label: Gtk.Label | None = None
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        close = Gtk.Button(label="Close")
        close.connect("clicked", self._on_close)
        header.pack_end(close)
        toolbar.add_top_bar(header)
        toolbar.set_content(self._build_content())
        self.set_child(toolbar)

    @property
    def rows(self) -> tuple[Adw.ActionRow, ...]:
        """Return the backlink rows for tests."""
        return tuple(self._rows)

    @property
    def page_title(self) -> str:
        """Return the page title shown in the dialog."""
        return self._page_title

    @property
    def alias_label(self) -> Gtk.Label | None:
        """Return the alias line for tests, or none when there are no aliases."""
        return self._alias_label

    def open_backlink(self, index: int) -> None:
        """Close the dialog and open the selected source page."""
        source = self._sources[index]
        self.close()
        self._on_open(source)

    def _build_content(self) -> Gtk.Widget:
        """Return the list or an explicit empty state, plus any aliases."""
        body = self._build_list()
        if not self._aliases:
            return body
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        label = Gtk.Label(label=f"Also known as: {', '.join(self._aliases)}", xalign=0)
        label.set_wrap(True)
        label.add_css_class("dim-label")
        self._alias_label = label
        box.append(label)
        box.append(body)
        return box

    def _build_list(self) -> Gtk.Widget:
        """Return the backlink list or an explicit empty state."""
        if not self._backlinks:
            return Adw.StatusPage(
                icon_name="insert-link-symbolic",
                title=_EMPTY_TITLE,
                description=_EMPTY_DESCRIPTION,
            )
        listing = Gtk.ListBox()
        listing.add_css_class("boxed-list")
        listing.set_selection_mode(Gtk.SelectionMode.NONE)
        listing.update_property(
            [Gtk.AccessibleProperty.LABEL],
            [f"Pages that link to {self._page_title}"],
        )
        listing.connect("row-activated", self._on_row_activated)
        for backlink in self._backlinks:
            row = self._build_row(backlink)
            self._rows.append(row)
            self._sources.append(backlink.source)
            listing.append(row)
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(listing)
        return scrolled

    @staticmethod
    def _build_row(backlink: Backlink) -> Adw.ActionRow:
        """Build one accessible source row."""
        row = Adw.ActionRow(title=backlink.source.text)
        row.set_subtitle(f"{backlink.text}: {backlink.context}")
        row.set_activatable(True)
        row.update_property(
            [Gtk.AccessibleProperty.LABEL],
            [f"Open {backlink.source.text}"],
        )
        return row

    def _on_row_activated(self, _listing: Gtk.ListBox, row: Adw.ActionRow) -> None:
        """Open the source page for the activated row."""
        if row in self._rows:
            self.open_backlink(self._rows.index(row))

    def _on_close(self, _button: Gtk.Button) -> None:
        """Close the dialog."""
        self.close()
