# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Small GLib loop helpers for UI tests."""

from __future__ import annotations

import time
from collections.abc import Callable  # noqa: TC003

from gi.repository import GLib


def pump() -> None:
    """Run pending main-loop work."""
    context = GLib.MainContext.default()
    while context.iteration(False):
        pass


def wait_until(predicate: Callable[[], bool], timeout: float = 5.0) -> bool:
    """Pump the loop until a predicate becomes true."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        pump()
        if predicate():
            return True
        time.sleep(0.01)
    return False
