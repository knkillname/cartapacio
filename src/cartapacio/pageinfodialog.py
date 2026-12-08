# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Show a read-only summary of the current page."""

from __future__ import annotations

from typing import TYPE_CHECKING

from cartapacio.bindings import Adw, Gtk

if TYPE_CHECKING:
    import datetime

    from cartapacio.domain.pages.metadata import MetadataDiagnostic
    from cartapacio.domain.pages.outline import PageOutline
    from cartapacio.domain.pages.page import Page

_EMPTY = "None"


class PageInfoDialog(Adw.Dialog):
    """Display metadata, statistics, and link counts without editing."""

    def __init__(
        self,
        page: Page,
        outline: PageOutline,
        *,
        modified: datetime.datetime | None = None,
        inbound: int = 0,
        outbound: int = 0,
    ) -> None:
        """Build the dialog for one page."""
        super().__init__(title="Page Information")
        self.set_content_width(560)
        self.set_content_height(620)
        self._page = page
        self._outline = outline
        self._rows: dict[str, Adw.ActionRow] = {}
        self._warning_rows: list[Adw.ActionRow] = []
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        close = Gtk.Button(label="Close")
        close.connect("clicked", self._on_close)
        header.pack_end(close)
        toolbar.add_top_bar(header)
        toolbar.set_content(self._build_content(modified, inbound, outbound))
        self.set_child(toolbar)

    @property
    def rows(self) -> dict[str, Adw.ActionRow]:
        """Return value rows keyed by their label."""
        return self._rows

    @property
    def warning_rows(self) -> tuple[Adw.ActionRow, ...]:
        """Return metadata warning rows."""
        return tuple(self._warning_rows)

    def _build_content(
        self,
        modified: datetime.datetime | None,
        inbound: int,
        outbound: int,
    ) -> Gtk.Widget:
        """Return the scrollable list of read-only values."""
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=18)
        box.set_margin_top(18)
        box.set_margin_bottom(18)
        box.set_margin_start(18)
        box.set_margin_end(18)
        box.append(self._group("Page", self._page_rows(modified, inbound, outbound)))
        box.append(self._group("Metadata", self._metadata_rows()))
        if self._page.header.metadata_diagnostics:
            box.append(self._group("Metadata Warnings", self._diagnostic_rows()))
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(box)
        return scrolled

    def _page_rows(
        self,
        modified: datetime.datetime | None,
        inbound: int,
        outbound: int,
    ) -> list[Adw.ActionRow]:
        """Return title, time, word, heading, and link rows."""
        headings = ", ".join(heading.text for heading in self._outline.headings)
        return [
            self._row("Title", self._outline.title),
            self._row("Created", self._format_time(self._page.header.created)),
            self._row("Modified", self._format_time(modified)),
            self._row("Words", str(self._outline.word_count)),
            self._row("Headings", self._heading_summary(headings)),
            self._row("Inbound Links", str(inbound)),
            self._row("Outbound Links", str(outbound)),
        ]

    def _metadata_rows(self) -> list[Adw.ActionRow]:
        """Return optional metadata rows."""
        metadata = self._page.header.metadata
        return [
            self._row("Description", metadata.description),
            self._row("Categories", self._join(metadata.categories)),
            self._row("Tags", self._join(metadata.tags)),
            self._row("Aliases", self._join(metadata.aliases)),
            self._row("Redirect", metadata.redirect),
        ]

    def _diagnostic_rows(self) -> list[Adw.ActionRow]:
        """Return one warning row per metadata diagnostic."""
        rows: list[Adw.ActionRow] = []
        for diagnostic in self._page.header.metadata_diagnostics:
            row = self._row(self._warning_title(diagnostic), diagnostic.message)
            self._warning_rows.append(row)
            rows.append(row)
        return rows

    def _row(self, name: str, value: str | None) -> Adw.ActionRow:
        """Build and register one read-only value row."""
        row = Adw.ActionRow(title=name)
        row.set_subtitle(value if value else _EMPTY)
        self._rows[name] = row
        return row

    @staticmethod
    def _group(name: str, rows: list[Adw.ActionRow]) -> Gtk.Widget:
        """Wrap rows in a labelled list group."""
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        label = Gtk.Label(label=name, xalign=0)
        label.add_css_class("heading")
        listing = Gtk.ListBox()
        listing.add_css_class("boxed-list")
        listing.set_selection_mode(Gtk.SelectionMode.NONE)
        listing.update_property([Gtk.AccessibleProperty.LABEL], [name])
        for row in rows:
            listing.append(row)
        box.append(label)
        box.append(listing)
        return box

    def _heading_summary(self, headings: str) -> str:
        """Return a compact heading count and list."""
        count = len(self._outline.headings)
        if count == 0:
            return _EMPTY
        return f"{count}: {headings}"

    @staticmethod
    def _join(values: tuple[str, ...]) -> str:
        """Join list values or return the empty marker."""
        return ", ".join(values) if values else _EMPTY

    @staticmethod
    def _format_time(value: datetime.datetime | None) -> str:
        """Format a timestamp for display."""
        if value is None:
            return "Unknown"
        return value.astimezone().isoformat(timespec="seconds")

    @staticmethod
    def _warning_title(diagnostic: MetadataDiagnostic) -> str:
        """Return the field name used by a warning row."""
        return f"Warning: {diagnostic.field}"

    def _on_close(self, _button: Gtk.Button) -> None:
        """Close the dialog."""
        self.close()
