# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Debounced, GTK-free autosave controller for page documents."""

from __future__ import annotations

import contextlib
import threading
from collections.abc import Callable  # noqa: TC003

DEFAULT_DELAY = 0.5


class Autosave:
    """Save the latest document after a quiet period or on demand."""

    def __init__(
        self,
        save: Callable[[str], object],
        *,
        delay: float = DEFAULT_DELAY,
        on_error: Callable[[Exception], None] | None = None,
        on_saved: Callable[[str], None] | None = None,
    ) -> None:
        """Store the save callback and optional notifications."""
        self._save = save
        self._delay = delay
        self._on_error = on_error
        self._on_saved = on_saved
        self._lock = threading.Lock()
        self._timer: threading.Timer | None = None
        self._pending: str | None = None

    @property
    def pending(self) -> str | None:
        """Return the document waiting to be saved, if any."""
        with self._lock:
            return self._pending

    @property
    def delay(self) -> float:
        """Return the debounce delay in seconds."""
        return self._delay

    @delay.setter
    def delay(self, value: float) -> None:
        """Set the debounce delay for subsequent edits."""
        self._delay = max(value, 0.0)

    def schedule(self, text: str) -> None:
        """Save text after the debounce period."""
        with self._lock:
            self._pending = text
            if self._timer is not None:
                self._timer.cancel()
            timer = threading.Timer(self._delay, self._write)
            timer.daemon = True
            self._timer = timer
            timer.start()

    def flush(self) -> bool:
        """Write any pending document immediately."""
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None
        return self._write()

    def cancel(self) -> None:
        """Discard any pending document without saving."""
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None
            self._pending = None

    def _write(self) -> bool:
        """Write the pending document and report success."""
        with self._lock:
            text = self._pending
            self._pending = None
            self._timer = None
        if text is None:
            return True
        try:
            self._save(text)
        except (OSError, ValueError) as error:
            with self._lock:
                self._pending = text
            if self._on_error is not None:
                self._on_error(error)
            return False
        if self._on_saved is not None:
            with contextlib.suppress(RuntimeError):
                self._on_saved(text)
        return True
