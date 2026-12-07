# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration test that verifies watcher suppression for self-writes."""

import pytest

from cartapacio.domain.pages.slug import VaultPath
from cartapacio.infrastructure.gio.watcher import GioFileWatcher
from tests.integration.test_file_watcher import EventPump
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration


class TestWatcherSelfWrite:
    """A write announced by the application does not echo back."""

    def test_suppressed_page_write_is_not_delivered(
        self,
        vault: VaultBuilder,
    ) -> None:
        """The watcher ignores the announced page path."""
        watcher = GioFileWatcher(vault.root, debounce_ms=20, suppression_ms=100)
        watcher.start()
        try:
            path = VaultPath("Home.md")
            watcher.suppress(path)
            (vault.root / "Home.md").write_text("self", encoding="utf-8")
            events = EventPump.until(watcher, timeout=1.0)
            assert all(event.path != path for event in events)
        finally:
            watcher.stop()
