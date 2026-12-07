# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the Gio file watcher."""

import time

import pytest
from gi.repository import Gio, GLib

from cartapacio.domain.file_watcher import FileEvent, FileEventKind
from cartapacio.domain.slug import VaultPath
from cartapacio.infrastructure.gio_file_watcher import GioFileWatcher
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class EventPump:
    """Drive the GLib main context until events arrive."""

    @staticmethod
    def until(
        watcher: GioFileWatcher,
        timeout: float = 3.0,
    ) -> tuple[FileEvent, ...]:
        """Return the first batch or an empty tuple on timeout."""
        deadline = time.monotonic() + timeout
        context = GLib.MainContext.default()
        while time.monotonic() < deadline:
            while context.iteration(False):
                pass
            events = watcher.drain()
            if events:
                return events
            time.sleep(0.01)
        return ()


class TestEventMapping:
    """Gio event types map to Cartapacio kinds."""

    @pytest.mark.parametrize(
        ("event", "kind"),
        [
            ("CREATED", FileEventKind.CREATED),
            ("CHANGED", FileEventKind.MODIFIED),
            ("CHANGES_DONE_HINT", FileEventKind.MODIFIED),
            ("ATTRIBUTE_CHANGED", FileEventKind.MODIFIED),
            ("DELETED", FileEventKind.DELETED),
            ("MOVED_OUT", FileEventKind.DELETED),
            ("RENAMED", FileEventKind.MOVED),
            ("MOVED", FileEventKind.MOVED),
            ("MOVED_IN", FileEventKind.MOVED),
            ("UNMOUNTED", None),
        ],
    )
    def test_maps_events(self, event: str, kind: FileEventKind | None) -> None:
        """Each Gio enum value has the documented classification."""
        assert GioFileWatcher.classify(getattr(Gio.FileMonitorEvent, event)) is kind


class TestWatcher:
    """The watcher observes real filesystem changes."""

    def test_created_modified_and_deleted(self, vault: VaultBuilder) -> None:
        """Created, modified, and deleted files produce matching events."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20)
        watcher.start()
        try:
            target = vault.root / "New.md"
            target.write_text("new", encoding="utf-8")
            assert any(
                event.kind is FileEventKind.CREATED and event.path == VaultPath("New.md")
                for event in EventPump.until(watcher)
            )

            target.write_text("changed", encoding="utf-8")
            assert any(
                event.kind is FileEventKind.MODIFIED and event.path == VaultPath("New.md")
                for event in EventPump.until(watcher)
            )

            target.unlink()
            assert any(
                event.kind is FileEventKind.DELETED and event.path == VaultPath("New.md")
                for event in EventPump.until(watcher)
            )
        finally:
            watcher.stop()

    def test_monitors_a_new_directory(self, vault: VaultBuilder) -> None:
        """A directory created after start is monitored."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20)
        watcher.start()
        try:
            directory = vault.root / "Sub"
            directory.mkdir()
            EventPump.until(watcher)
            (directory / "Child.md").write_text("child", encoding="utf-8")
            assert any(event.path == VaultPath("Sub/Child.md") for event in EventPump.until(watcher))
        finally:
            watcher.stop()

    def test_suppresses_a_self_write(self, vault: VaultBuilder) -> None:
        """A suppressed path does not deliver its next event."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20, suppression_ms=50)
        watcher.start()
        try:
            path = VaultPath("Self.md")
            watcher.suppress(path)
            (vault.root / "Self.md").write_text("self", encoding="utf-8")
            events = EventPump.until(watcher, timeout=1.0)
            assert all(event.path != path for event in events)
        finally:
            watcher.stop()

    def test_suppression_expires(self, vault: VaultBuilder) -> None:
        """A later external write is delivered after the window."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20, suppression_ms=20)
        watcher.start()
        try:
            path = VaultPath("Later.md")
            watcher.suppress(path)
            time.sleep(0.05)
            (vault.root / "Later.md").write_text("later", encoding="utf-8")
            assert any(event.path == path for event in EventPump.until(watcher))
        finally:
            watcher.stop()

    def test_start_twice_keeps_one_watcher(self, vault: VaultBuilder) -> None:
        """Starting twice does not duplicate monitors."""
        batches: list[tuple[FileEvent, ...]] = []
        watcher = GioFileWatcher(vault.root, debounce_ms=20)
        watcher.start(batches.append)
        watcher.start(batches.append)
        try:
            (vault.root / "Once.md").write_text("once", encoding="utf-8")
            deadline = time.monotonic() + 2.0
            while time.monotonic() < deadline and not batches:
                while GLib.MainContext.default().iteration(False):
                    pass
                time.sleep(0.01)
            assert batches
            assert any(event.path == VaultPath("Once.md") for event in batches[0])
        finally:
            watcher.stop()

    def test_ignores_a_symbolic_link(self, vault: VaultBuilder) -> None:
        """A symbolic link is not reported."""
        target = vault.root / "Target.md"
        target.write_text("target", encoding="utf-8")
        watcher = GioFileWatcher(vault.root, debounce_ms=20)
        watcher.start()
        try:
            (vault.root / "Link.md").symlink_to(target)
            events = EventPump.until(watcher, timeout=1.0)
            assert all(event.path != VaultPath("Link.md") for event in events)
        finally:
            watcher.stop()

    def test_ignores_hidden_files(self, vault: VaultBuilder) -> None:
        """Hidden files produce no event."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20)
        watcher.start()
        try:
            (vault.root / ".draft.md").write_text("hidden", encoding="utf-8")
            events = EventPump.until(watcher, timeout=1.0)
            assert all(not event.path.as_posix().startswith(".") for event in events)
        finally:
            watcher.stop()

    def test_stop_stops_delivery(self, vault: VaultBuilder) -> None:
        """Nothing is delivered after stop."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20)
        watcher.start()
        watcher.stop()
        (vault.root / "After.md").write_text("after", encoding="utf-8")
        assert EventPump.until(watcher, timeout=1.0) == ()
