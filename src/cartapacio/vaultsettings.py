# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Read and write the visible, versioned settings file inside a vault.

The loader never blocks a vault: malformed input becomes a warning plus safe
defaults. The writer merges into the existing mapping so unknown keys survive.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING

import yaml

from cartapacio.appearance import Appearance
from cartapacio.infrastructure.atomic import AtomicWriter

if TYPE_CHECKING:
    from collections.abc import Mapping
    from pathlib import Path
    from typing import Self

VAULT_SETTINGS_FILENAME = "cartapacio.yaml"
"""Visible settings file at the vault root."""

SUPPORTED_SCHEMA_VERSION = 1
"""Newest vault settings schema this application understands."""

MAX_SETTINGS_BYTES = 64 * 1024
"""Maximum size of the settings file in UTF-8 bytes."""


class VaultSettingsProblem(StrEnum):
    """Reasons a vault settings file cannot be applied in full."""

    UNREADABLE = "unreadable"
    TOO_LARGE = "too-large"
    MALFORMED = "malformed"
    UNSUPPORTED_VERSION = "unsupported-version"
    MISSING_FIELD = "missing-field"
    INVALID_FIELD = "invalid-field"


@dataclass(frozen=True, slots=True)
class VaultSettingsWarning:
    """A readable warning produced while loading vault settings."""

    problem: VaultSettingsProblem
    message: str


@dataclass(frozen=True, slots=True)
class VaultSettings:
    """Deliberate per-vault overrides."""

    schema_version: int = SUPPORTED_SCHEMA_VERSION
    appearance: Appearance | None = None
    """Colour scheme override, or none to use the app-wide default."""
    disabled_plugins: frozenset[str] = frozenset()
    """Plugin identifiers the vault switches off."""

    enabled_plugins: frozenset[str] = frozenset()
    """Local plugin identifiers the reader enabled for this vault."""

    def with_disabled_plugins(self, disabled: frozenset[str]) -> Self:
        """Return a copy with a different disabled plugin list."""
        return VaultSettings(
            schema_version=self.schema_version,
            appearance=self.appearance,
            disabled_plugins=disabled,
            enabled_plugins=self.enabled_plugins,
        )

    def with_enabled_plugins(self, enabled: frozenset[str]) -> Self:
        """Return a copy with a different enabled local plugin list."""
        return VaultSettings(
            schema_version=self.schema_version,
            appearance=self.appearance,
            disabled_plugins=self.disabled_plugins,
            enabled_plugins=enabled,
        )


@dataclass(frozen=True, slots=True)
class VaultSettingsLoad:
    """The effective settings and any warnings from one load."""

    settings: VaultSettings
    warnings: tuple[VaultSettingsWarning, ...] = ()

    @property
    def has_warnings(self) -> bool:
        """Return whether loading produced at least one warning."""
        return bool(self.warnings)


class VaultSettingsFile:
    """Load and update one vault's ``cartapacio.yaml``."""

    def __init__(self, path: Path) -> None:
        """Store the settings file path."""
        self._path = path

    @classmethod
    def for_vault(cls, root: Path) -> Self:
        """Return the settings file for a vault root."""
        return cls(root / VAULT_SETTINGS_FILENAME)

    @property
    def path(self) -> Path:
        """Return the settings file path."""
        return self._path

    def load(self) -> VaultSettingsLoad:
        """Return the effective settings and warnings for the file."""
        if not self._path.exists():
            return VaultSettingsLoad(VaultSettings())
        text, warning = self._read_text()
        if warning is not None:
            return VaultSettingsLoad(VaultSettings(), (warning,))
        if text is None:
            return VaultSettingsLoad(VaultSettings())
        try:
            loaded = yaml.safe_load(text)
        except yaml.YAMLError:
            return self._failure(
                VaultSettingsProblem.MALFORMED,
                "The settings file is not valid YAML.",
            )
        if loaded is None:
            mapping: dict[object, object] = {}
        elif isinstance(loaded, dict):
            mapping = loaded
        else:
            return self._failure(
                VaultSettingsProblem.MALFORMED,
                "The settings file must contain a YAML mapping.",
            )
        return self._parse(mapping)

    def write(self, values: Mapping[str, object]) -> None:
        """Merge values into the existing mapping and write it atomically."""
        mapping = self._read_mapping()
        mapping.update(values)
        self._write(mapping)

    def write_appearance(self, appearance: Appearance | None) -> None:
        """Store or clear the per-vault appearance override."""
        mapping = self._read_mapping()
        if appearance is None:
            mapping.pop("appearance", None)
        else:
            mapping["appearance"] = appearance.value
        self._write(mapping)

    def write_disabled_plugins(self, disabled: frozenset[str]) -> None:
        """Store or clear the per-vault disabled plugin list."""
        self._write_plugin_list("disabled", disabled)

    def write_enabled_plugins(self, enabled: frozenset[str]) -> None:
        """Store or clear the per-vault enabled local plugin list."""
        self._write_plugin_list("enabled", enabled)

    def _write_plugin_list(self, name: str, identifiers: frozenset[str]) -> None:
        """Merge one plugin identifier list into the settings mapping."""
        mapping = self._read_mapping()
        raw_plugins = mapping.get("plugins")
        plugins: dict[object, object] = raw_plugins if isinstance(raw_plugins, dict) else {}
        if identifiers:
            plugins[name] = sorted(identifiers)
        else:
            plugins.pop(name, None)
        if plugins:
            mapping["plugins"] = plugins
        else:
            mapping.pop("plugins", None)
        self._write(mapping)

    def _parse(self, data: dict[object, object]) -> VaultSettingsLoad:
        if "schema-version" not in data:
            return self._failure(
                VaultSettingsProblem.MISSING_FIELD,
                "The settings file has no schema-version.",
            )
        version = data["schema-version"]
        if not isinstance(version, int) or isinstance(version, bool) or version < 1:
            return self._failure(
                VaultSettingsProblem.INVALID_FIELD,
                "schema-version must be an integer of at least 1.",
            )
        if version > SUPPORTED_SCHEMA_VERSION:
            return self._failure(
                VaultSettingsProblem.UNSUPPORTED_VERSION,
                f"The settings file uses schema {version}; this version supports {SUPPORTED_SCHEMA_VERSION}.",
            )
        appearance, appearance_warnings = self._appearance(data.get("appearance"))
        disabled, enabled, plugin_warnings = self._plugins(data.get("plugins"))
        return VaultSettingsLoad(
            VaultSettings(
                schema_version=version,
                appearance=appearance,
                disabled_plugins=disabled,
                enabled_plugins=enabled,
            ),
            (*appearance_warnings, *plugin_warnings),
        )

    def _appearance(
        self,
        raw: object,
    ) -> tuple[Appearance | None, tuple[VaultSettingsWarning, ...]]:
        if raw is None:
            return None, ()
        if isinstance(raw, str):
            try:
                return Appearance(raw), ()
            except ValueError:
                pass
        return None, (
            VaultSettingsWarning(
                problem=VaultSettingsProblem.INVALID_FIELD,
                message="appearance must be follow-system, light, or dark.",
            ),
        )

    def _plugins(
        self,
        raw: object,
    ) -> tuple[frozenset[str], frozenset[str], tuple[VaultSettingsWarning, ...]]:
        if raw is None:
            return frozenset(), frozenset(), ()
        if not isinstance(raw, dict):
            return (
                frozenset(),
                frozenset(),
                (
                    VaultSettingsWarning(
                        problem=VaultSettingsProblem.INVALID_FIELD,
                        message="plugins must be a mapping.",
                    ),
                ),
            )
        disabled, disabled_warning = self._identifiers(raw.get("disabled"), "plugins.disabled")
        enabled, enabled_warning = self._identifiers(raw.get("enabled"), "plugins.enabled")
        warnings = tuple(warning for warning in (disabled_warning, enabled_warning) if warning is not None)
        return disabled, enabled, warnings

    @staticmethod
    def _identifiers(
        raw: object,
        field: str,
    ) -> tuple[frozenset[str], VaultSettingsWarning | None]:
        if raw is None:
            return frozenset(), None
        if not isinstance(raw, list):
            return frozenset(), VaultSettingsWarning(
                problem=VaultSettingsProblem.INVALID_FIELD,
                message=f"{field} must be a list of plugin identifiers.",
            )
        names = {entry for entry in raw if isinstance(entry, str)}
        if len(names) != len(raw):
            return frozenset(names), VaultSettingsWarning(
                problem=VaultSettingsProblem.INVALID_FIELD,
                message=f"{field} entries must be strings.",
            )
        return frozenset(names), None

    def _read_text(self) -> tuple[str | None, VaultSettingsWarning | None]:
        try:
            data = self._path.read_bytes()
        except OSError:
            return None, VaultSettingsWarning(
                problem=VaultSettingsProblem.UNREADABLE,
                message="The settings file could not be read.",
            )
        if len(data) > MAX_SETTINGS_BYTES:
            return None, VaultSettingsWarning(
                problem=VaultSettingsProblem.TOO_LARGE,
                message=f"The settings file exceeds {MAX_SETTINGS_BYTES} bytes.",
            )
        try:
            return data.decode("utf-8"), None
        except UnicodeDecodeError:
            return None, VaultSettingsWarning(
                problem=VaultSettingsProblem.MALFORMED,
                message="The settings file is not valid UTF-8.",
            )

    def _read_mapping(self) -> dict[object, object]:
        if not self._path.exists():
            return {}
        text, warning = self._read_text()
        if warning is not None or text is None:
            return {}
        try:
            loaded = yaml.safe_load(text)
        except yaml.YAMLError:
            return {}
        if loaded is None:
            return {}
        return loaded if isinstance(loaded, dict) else {}

    def _write(self, mapping: dict[object, object]) -> None:
        ordered: dict[object, object] = {
            "schema-version": mapping.pop("schema-version", SUPPORTED_SCHEMA_VERSION),
        }
        ordered.update(mapping)
        text = yaml.safe_dump(
            ordered,
            sort_keys=False,
            allow_unicode=True,
            default_flow_style=False,
        )
        AtomicWriter.atomic_write_text(self._path, text)

    @staticmethod
    def _failure(
        problem: VaultSettingsProblem,
        message: str,
    ) -> VaultSettingsLoad:
        return VaultSettingsLoad(
            VaultSettings(),
            (VaultSettingsWarning(problem=problem, message=message),),
        )
