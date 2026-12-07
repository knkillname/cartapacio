# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Watch a Wiki Folder with recursive Gio file monitors."""

from __future__ import annotations

import pathlib
import time
from collections.abc import Callable  # noqa: TC003

from gi.repository import GLib

from cartapacio.bindings import Gio
from cartapacio.domain.file_watcher import FileEvent, FileEventKind
from cartapacio.domain.slug import VaultPath

_DEFAULT_DEBOUNCE_MS = 100
_DEFAULT_SUPPRESSION_MS = 500


class GioFileWatcher:
    """Recursive, debounced watcher backed by Gio.FileMonitor."""

    def __init__(
        self,
        root: pathlib.Path,
        *,
        debounce_ms: int = _DEFAULT_DEBOUNCE_MS,
        suppression_ms: int = _DEFAULT_SUPPRESSION_MS,
    ) -> None:
        """Store the vault root, debounce interval, and suppression window."""
        self._root = root.resolve()
        self._debounce_ms = debounce_ms
        self._suppression_seconds = suppression_ms / 1000
        self._monitors: dict[pathlib.Path, tuple[Gio.FileMonitor, int]] = {}
        self._pending: list[FileEvent] = []
        self._batches: list[tuple[FileEvent, ...]] = []
        self._timeout_id = 0
        self._callback: Callable[[tuple[FileEvent, ...]], None] | None = None
        self._suppressed: dict[str, float] = {}
        self._running = False

    def start(
        self,
        callback: Callable[[tuple[FileEvent, ...]], None] | None = None,
    ) -> None:
        """Begin recursive monitoring."""
        if self._running:
            return
        self._running = True
        self._callback = callback
        self._add_monitor(self._root)

    def stop(self) -> None:
        """Release every monitor and pending timeout."""
        self._running = False
        self._callback = None
        if self._timeout_id:
            GLib.source_remove(self._timeout_id)
            self._timeout_id = 0
        for path in list(self._monitors):
            self._remove_monitor(path)
        self._pending.clear()

    def drain(self) -> tuple[FileEvent, ...]:
        """Flush pending events and return every undrained event."""
        self._flush()
        events = [event for batch in self._batches for event in batch]
        self._batches.clear()
        return tuple(events)

    def suppress(self, path: VaultPath) -> None:
        """Ignore the next event for a path."""
        self._suppressed[path.as_posix()] = time.monotonic() + self._suppression_seconds

    def _add_monitor(self, directory: pathlib.Path) -> None:
        """Create a monitor and recurse into eligible subdirectories."""
        if not self._running or directory in self._monitors:
            return
        try:
            monitor = Gio.File.new_for_path(str(directory)).monitor_directory(
                Gio.FileMonitorFlags.WATCH_MOVES,
                None,
            )
        except GLib.Error:
            return
        monitor.set_rate_limit(self._debounce_ms)
        handler = monitor.connect("changed", self._on_changed)
        self._monitors[directory] = (monitor, handler)
        try:
            children = list(directory.iterdir())
        except OSError:
            return
        for child in children:
            if child.is_dir() and self._eligible(child):
                self._add_monitor(child)

    def _remove_monitor(self, directory: pathlib.Path) -> None:
        """Cancel one monitor."""
        monitor, handler = self._monitors.pop(directory)
        monitor.disconnect(handler)
        monitor.cancel()

    def _remove_monitor_tree(self, directory: pathlib.Path) -> None:
        """Cancel a monitor and every monitor below it."""
        for path in [path for path in self._monitors if path == directory or path.is_relative_to(directory)]:
            self._remove_monitor(path)

    def _on_changed(
        self,
        _monitor: Gio.FileMonitor,
        file: Gio.File | None,
        _other_file: Gio.File | None,
        event_type: Gio.FileMonitorEvent,
    ) -> None:
        """Classify a Gio event and buffer it."""
        if not self._running or file is None:
            return
        raw = file.get_path()
        if raw is None:
            return
        path = pathlib.Path(raw)
        if path == self._root or not self._eligible(path):
            return
        relative = VaultPath(path.relative_to(self._root).as_posix())
        suppressed_until = self._suppressed.get(relative.as_posix())
        if suppressed_until is not None:
            if time.monotonic() <= suppressed_until:
                return
            del self._suppressed[relative.as_posix()]
        kind = self.classify(event_type)
        if kind is None:
            return
        if kind is FileEventKind.CREATED and path.is_dir():
            self._add_monitor(path)
        if kind is FileEventKind.DELETED:
            self._remove_monitor_tree(path)
        self._pending.append(FileEvent(kind=kind, path=relative))
        self._schedule()

    @staticmethod
    def classify(event_type: Gio.FileMonitorEvent) -> FileEventKind | None:
        """Map a Gio event to a Cartapacio event kind."""
        if event_type is Gio.FileMonitorEvent.CREATED:
            return FileEventKind.CREATED
        if event_type in {
            Gio.FileMonitorEvent.CHANGED,
            Gio.FileMonitorEvent.CHANGES_DONE_HINT,
            Gio.FileMonitorEvent.ATTRIBUTE_CHANGED,
        }:
            return FileEventKind.MODIFIED
        if event_type in {
            Gio.FileMonitorEvent.DELETED,
            Gio.FileMonitorEvent.MOVED_OUT,
        }:
            return FileEventKind.DELETED
        if event_type in {
            Gio.FileMonitorEvent.RENAMED,
            Gio.FileMonitorEvent.MOVED,
            Gio.FileMonitorEvent.MOVED_IN,
        }:
            return FileEventKind.MOVED
        return None

    def _schedule(self) -> None:
        """Schedule one debounced flush."""
        if self._timeout_id:
            return
        self._timeout_id = GLib.timeout_add(self._debounce_ms, self._flush_timeout)

    def _flush_timeout(self) -> bool:
        """Flush from the main loop."""
        self._timeout_id = 0
        self._flush()
        return False

    def _flush(self) -> None:
        """Deliver the current pending batch."""
        if self._timeout_id:
            GLib.source_remove(self._timeout_id)
            self._timeout_id = 0
        if not self._pending:
            return
        batch = tuple(self._pending)
        self._pending.clear()
        self._batches.append(batch)
        if self._callback is not None:
            self._callback(batch)

    def _eligible(self, path: pathlib.Path) -> bool:
        """Reject hidden components and symbolic links."""
        try:
            relative = path.relative_to(self._root)
        except ValueError:
            return False
        if any(part.startswith(".") for part in relative.parts):
            return False
        return not path.is_symlink()
