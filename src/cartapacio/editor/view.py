# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Markdown source editor backed by GtkSourceView."""

from __future__ import annotations

import typing

from cartapacio.bindings import Gdk, Gtk, GtkSource

_FRONT_MATTER_FENCE = "---"


class EditorView(Gtk.Box):
    """Editable Markdown source with GtkSourceView highlighting."""

    def __init__(self) -> None:
        """Build the source view and its Markdown buffer."""
        super().__init__(orientation=Gtk.Orientation.VERTICAL)
        self._view = GtkSource.View()
        self._view.set_monospace(True)
        self._view.set_wrap_mode(Gtk.WrapMode.WORD_CHAR)
        self._view.set_auto_indent(True)
        self._view.set_highlight_current_line(True)
        self._view.set_tab_width(4)
        self._buffer = self._view.get_buffer()
        language = GtkSource.LanguageManager.get_default().get_language("markdown")
        if language is not None:
            self._buffer.set_language(language)
        self._front_matter_tag = self._buffer.create_tag(
            "front-matter",
            foreground="#7a7a7a",
            style="italic",
        )
        self._changed_callback: object = None
        self._changed_connected = False
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(self._view)
        self.append(scrolled)
        self._install_shortcuts()

    @property
    def view(self) -> GtkSource.View:
        """Return the underlying source view."""
        return self._view

    @property
    def buffer(self) -> GtkSource.Buffer:
        """Return the underlying source buffer."""
        return self._buffer

    def set_text(self, text: str) -> None:
        """Replace the buffer while suppressing change notifications."""
        if self._changed_connected:
            self._buffer.handler_block_by_func(self._on_changed)
        self._buffer.set_text(text)
        if self._changed_connected:
            self._buffer.handler_unblock_by_func(self._on_changed)
        self._highlight_front_matter()

    def get_text(self) -> str:
        """Return the full buffer text."""
        start, end = self._buffer.get_bounds()
        return self._buffer.get_text(start, end, True)

    def insert_markdown_link(
        self,
        label: str,
        target: str,
        *,
        image: bool = False,
    ) -> str:
        """Insert a Markdown link at the cursor and return the inserted text."""
        destination = f"<{target}>" if any(char in target for char in " ()<>") else target
        bounds = self._buffer.get_selection_bounds()
        if bounds:
            start, end = bounds
            selected = self._buffer.get_text(start, end, True).strip()
            text_label = selected or label
            snippet = f"![{text_label}]({destination})" if image else f"[{text_label}]({destination})"
            self._buffer.begin_user_action()
            self._buffer.delete(start, end)
            self._buffer.insert(start, snippet)
            self._buffer.end_user_action()
            self._highlight_front_matter()
            return snippet
        insert = self._buffer.get_iter_at_mark(self._buffer.get_insert())
        offset = insert.get_offset()
        document = self.get_text()
        prefix = "" if offset == 0 or document[offset - 1] == "\n" else "\n"
        suffix = "" if offset == len(document) or document[offset] == "\n" else "\n"
        snippet = f"![{label}]({destination})" if image else f"[{label}]({destination})"
        self._buffer.begin_user_action()
        self._buffer.insert_at_cursor(f"{prefix}{snippet}{suffix}")
        self._buffer.end_user_action()
        self._highlight_front_matter()
        return snippet

    def connect_changed(self, callback: object) -> None:
        """Call callback whenever the buffer changes."""
        self._changed_callback = callback
        if not self._changed_connected:
            self._buffer.connect("changed", self._on_changed)
            self._changed_connected = True

    def _on_changed(self, _buffer: GtkSource.Buffer) -> None:
        """Forward buffer changes to the registered callback."""
        self._highlight_front_matter()
        callback = self._changed_callback
        if callable(callback):
            callback(self.get_text())

    def bold(self) -> None:
        """Wrap the selection in bold markers."""
        self._wrap_selection("**", "**")

    def italic(self) -> None:
        """Wrap the selection in italic markers."""
        self._wrap_selection("*", "*")

    def _wrap_selection(self, prefix: str, suffix: str) -> None:
        """Wrap selected text or insert markers at the cursor."""
        bounds = self._buffer.get_selection_bounds()
        if bounds:
            start, end = bounds
            selected = self._buffer.get_text(start, end, True)
            self._buffer.begin_user_action()
            self._buffer.delete(start, end)
            self._buffer.insert(start, f"{prefix}{selected}{suffix}")
            self._buffer.end_user_action()
            return
        self._buffer.begin_user_action()
        self._buffer.insert_at_cursor(f"{prefix}{suffix}")
        end = self._buffer.get_iter_at_mark(self._buffer.get_insert())
        start = end.copy()
        if not start.backward_chars(len(suffix)):
            return
        self._buffer.place_cursor(start)
        self._buffer.end_user_action()

    def undo(self) -> None:
        """Undo the last edit."""
        self._buffer.undo()

    def redo(self) -> None:
        """Redo the last undone edit."""
        self._buffer.redo()

    def select_all(self) -> None:
        """Select the whole document."""
        self._buffer.select_range(*self._buffer.get_bounds())

    def cut(self) -> None:
        """Cut the selection to the clipboard."""
        typing.cast("Gtk.TextView", self._view).emit("cut-clipboard")

    def copy(self) -> None:
        """Copy the selection to the clipboard."""
        typing.cast("Gtk.TextView", self._view).emit("copy-clipboard")

    def paste(self) -> None:
        """Paste the clipboard at the cursor."""
        typing.cast("Gtk.TextView", self._view).emit("paste-clipboard")

    def grab_editor_focus(self) -> None:
        """Give the source view keyboard focus."""
        self._view.grab_focus()

    def _install_shortcuts(self) -> None:
        """Bind bold and italic to Ctrl+B and Ctrl+I."""
        controller = Gtk.EventControllerKey()
        controller.connect("key-pressed", self._on_key_pressed)
        self._view.add_controller(controller)

    def _on_key_pressed(
        self,
        _controller: Gtk.EventControllerKey,
        keyval: int,
        _keycode: int,
        state: Gdk.ModifierType,
    ) -> bool:
        """Handle bold and italic shortcuts."""
        if not state & Gdk.ModifierType.CONTROL_MASK:
            return False
        if keyval == Gdk.KEY_b:
            self.bold()
            return True
        if keyval == Gdk.KEY_i:
            self.italic()
            return True
        return False

    def _highlight_front_matter(self) -> None:
        """Dim the leading front-matter block when present."""
        text = self.get_text()
        self._buffer.remove_tag(self._front_matter_tag, *self._buffer.get_bounds())
        if not text.startswith(_FRONT_MATTER_FENCE):
            return
        closing = text.find(
            f"\n{_FRONT_MATTER_FENCE}",
            len(_FRONT_MATTER_FENCE),
        )
        if closing < 0:
            return
        end_offset = closing + len(_FRONT_MATTER_FENCE) + 1
        start = self._buffer.get_iter_at_offset(0)
        end = self._buffer.get_iter_at_offset(end_offset)
        self._buffer.apply_tag(self._front_matter_tag, start, end)
