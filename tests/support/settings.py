# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Settings backed by a temporary schema and an in-memory backend."""

import pathlib
import shutil
import subprocess
import tempfile

from cartapacio.bindings import Gio
from cartapacio.settings import CartapacioSettings


class MemorySettingsFactory:
    """Build settings that never touch the user's configuration."""

    def __init__(self, schema_path: pathlib.Path | None = None) -> None:
        """Compile the schema into a private temporary directory."""
        repository = pathlib.Path(__file__).resolve().parents[2]
        source = schema_path or (repository / "data" / f"{CartapacioSettings.SCHEMA_ID}.gschema.xml")
        self._directory = tempfile.TemporaryDirectory()
        shutil.copy(source, self._directory.name)
        subprocess.run(
            ["glib-compile-schemas", "--strict", self._directory.name],
            check=True,
            capture_output=True,
            text=True,
        )
        self._schema_source = Gio.SettingsSchemaSource.new_from_directory(
            self._directory.name,
            None,
            True,
        )
        self._backend = Gio.memory_settings_backend_new()

    def create(self) -> CartapacioSettings:
        """Return settings sharing the factory's in-memory backend."""
        schema = self._schema_source.lookup(CartapacioSettings.SCHEMA_ID, True)
        assert schema is not None
        settings = Gio.Settings.new_full(schema, self._backend, None)
        return CartapacioSettings(settings)

    def close(self) -> None:
        """Remove the temporary schema directory."""
        self._directory.cleanup()
