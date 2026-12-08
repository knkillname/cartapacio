# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Discover and load explicitly trusted local plugins.

Local plugins run in-process with application privileges. The repository
validates every manifest and contribution before a plugin reaches the host, and
records readable diagnostics instead of raising.
"""

from __future__ import annotations

import importlib.util
import os
import pathlib
import re
import shutil
import tempfile
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING

import yaml

from cartapacio.plugins.api import PLUGIN_API_VERSION, Plugin, PluginManifest
from cartapacio.plugins.host import DiagnosticLevel, PluginDiagnostic

if TYPE_CHECKING:
    from collections.abc import Mapping

MANIFEST_FILENAME = "plugin.yaml"
"""Manifest file inside every local plugin directory."""

CAPABILITIES = {
    "fenced-blocks": "fenced_blocks",
    "widget-fences": "widget_fences",
    "html-classes": "html_classes",
    "link-decorators": "link_decorators",
    "heading-decorators": "heading_decorators",
    "document-decorators": "document_decorators",
    "metadata-fields": "metadata_fields",
    "index-providers": "index_providers",
    "styles": "styles",
    "panels": "panels",
}
"""Known capability labels and the contribution attribute each covers."""

_REQUIRED_TEXT = ("name", "author", "version", "description", "entry")
_IDENTIFIER = re.compile(r"^[a-z0-9][a-z0-9._-]*$")


class LocalPluginError(ValueError):
    """A local plugin cannot be installed or removed."""


@dataclass(frozen=True, slots=True)
class LocalPluginRecord:
    """One discovered local plugin, loaded or rejected."""

    directory: pathlib.Path
    """Plugin directory."""

    manifest: PluginManifest | None
    """Parsed manifest when it passed validation."""

    plugin: Plugin | None
    """Loaded plugin, or none when the record has problems."""

    problems: tuple[str, ...] = ()
    """Readable validation or import problems."""

    entry: pathlib.Path | None = None
    """Entry module path when the manifest passed validation."""

    @property
    def valid(self) -> bool:
        """Return whether the manifest passed validation."""
        return self.manifest is not None and not self.problems

    @property
    def plugin_id(self) -> str:
        """Return the manifest identifier or the directory name."""
        if self.manifest is not None:
            return self.manifest.plugin_id
        return self.directory.name

    @property
    def available(self) -> bool:
        """Return whether the plugin loaded without problems."""
        return self.plugin is not None and not self.problems

    @property
    def diagnostics(self) -> tuple[PluginDiagnostic, ...]:
        """Return one diagnostic per readable problem."""
        return tuple(
            PluginDiagnostic(
                plugin_id=self.plugin_id,
                level=DiagnosticLevel.ERROR,
                message=message,
            )
            for message in self.problems
        )


class LocalPluginRepository:
    """The per-user folder of local plugin directories."""

    def __init__(self, root: pathlib.Path | None = None) -> None:
        """Use the supplied root or the documented per-user folder."""
        self._root = root if root is not None else self.default_root()

    @staticmethod
    def default_root() -> pathlib.Path:
        """Return the documented per-user plugin folder."""
        base = pathlib.Path(
            os.environ.get("XDG_DATA_HOME", pathlib.Path.home() / ".local" / "share"),
        )
        return base / "cartapacio" / "plugins"

    @property
    def root(self) -> pathlib.Path:
        """Return the plugin folder."""
        return self._root

    def discover(self) -> tuple[LocalPluginRecord, ...]:
        """Return every plugin directory in stable order."""
        if not self._root.is_dir():
            return ()
        records: list[LocalPluginRecord] = []
        seen: dict[str, LocalPluginRecord] = {}
        for directory in sorted(self._root.iterdir(), key=lambda path: path.name):
            if not directory.is_dir():
                continue
            record = self._manifest_record(directory)
            existing = seen.get(record.plugin_id)
            if existing is not None:
                record = replace(
                    record,
                    plugin=None,
                    problems=(
                        *record.problems,
                        f"duplicate plugin identifier; kept {existing.directory.name}",
                    ),
                )
            else:
                seen[record.plugin_id] = record
            records.append(record)
        return tuple(records)

    def install(self, source: pathlib.Path) -> LocalPluginRecord:
        """Validate and copy a plugin directory into the per-user folder."""
        source = source.resolve()
        if not source.is_dir():
            message = f"{source} is not a directory"
            raise LocalPluginError(message)
        record = self._manifest_record(source)
        if not record.valid:
            message = "; ".join(record.problems) or "the plugin is not valid"
            raise LocalPluginError(message)
        manifest = record.manifest
        if manifest is None:
            message = "the plugin manifest is missing"
            raise LocalPluginError(message)
        target = self._root / manifest.plugin_id
        if target.exists():
            message = f"a plugin named {manifest.plugin_id} is already installed"
            raise LocalPluginError(message)
        self._root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=self._root, prefix=".install-") as temporary:
            staging = pathlib.Path(temporary) / manifest.plugin_id
            shutil.copytree(source, staging)
            staging.rename(target)
        return self._manifest_record(target)

    def remove(self, plugin_id: str) -> None:
        """Delete one installed plugin directory."""
        if not _IDENTIFIER.fullmatch(plugin_id):
            message = f"invalid plugin identifier {plugin_id!r}"
            raise LocalPluginError(message)
        target = self._root / plugin_id
        if not target.is_dir():
            message = f"plugin {plugin_id} is not installed"
            raise LocalPluginError(message)
        if not target.resolve().is_relative_to(self._root.resolve()):
            message = "plugin directory escapes the plugin folder"
            raise LocalPluginError(message)
        shutil.rmtree(target)

    def _manifest_record(self, directory: pathlib.Path) -> LocalPluginRecord:
        """Parse one manifest without importing its code."""
        manifest_path = directory / MANIFEST_FILENAME
        if not manifest_path.is_file():
            return LocalPluginRecord(
                directory=directory,
                manifest=None,
                plugin=None,
                problems=(f"missing {MANIFEST_FILENAME}",),
            )
        try:
            raw = yaml.safe_load(manifest_path.read_text(encoding="utf-8"))
        except (OSError, yaml.YAMLError) as error:
            return self._failure(directory, f"cannot read {MANIFEST_FILENAME}: {error}")
        if not isinstance(raw, dict):
            return self._failure(directory, f"{MANIFEST_FILENAME} must contain a mapping")
        parsed = self._manifest(raw, directory)
        if isinstance(parsed, str):
            return self._failure(directory, parsed)
        manifest, entry = parsed
        return LocalPluginRecord(
            directory=directory,
            manifest=manifest,
            plugin=None,
            entry=entry,
        )

    def load(self, record: LocalPluginRecord) -> LocalPluginRecord:
        """Import one validated manifest, isolating every failure."""
        if not record.valid or record.manifest is None or record.entry is None:
            return record
        plugin = self._import(record.directory, record.entry, record.manifest)
        if isinstance(plugin, str):
            return replace(record, plugin=None, problems=(plugin,))
        problems = self._contributions(plugin, record.manifest)
        return replace(
            record,
            plugin=plugin if not problems else None,
            problems=tuple(problems),
        )

    @staticmethod
    def _failure(directory: pathlib.Path, message: str) -> LocalPluginRecord:
        """Return a record for a manifest that could not be read."""
        return LocalPluginRecord(
            directory=directory,
            manifest=None,
            plugin=None,
            problems=(message,),
        )

    def _manifest(
        self,
        raw: Mapping[object, object],
        directory: pathlib.Path,
    ) -> tuple[PluginManifest, pathlib.Path] | str:
        """Validate a manifest mapping and return the manifest and entry path."""
        identity = self._identity(raw)
        if isinstance(identity, str):
            return identity
        plugin_id, api_version = identity
        text = self._text_fields(raw)
        if isinstance(text, str):
            return text
        capabilities = self._capabilities(raw.get("capabilities"))
        if isinstance(capabilities, str):
            return capabilities
        entry = self._entry(directory, text["entry"])
        if entry is None:
            return "entry must point to a file inside the plugin directory"
        manifest = PluginManifest(
            plugin_id=plugin_id,
            name=text["name"],
            version=text["version"],
            author=text["author"],
            api_version=api_version,
            description=text["description"],
            capabilities=capabilities,
        )
        return manifest, entry

    @staticmethod
    def _identity(raw: Mapping[object, object]) -> tuple[str, int] | str:
        """Validate the identifier and API version."""
        missing = [name for name in ("id", "api-version", *_REQUIRED_TEXT) if name not in raw]
        if missing:
            return "missing manifest field(s): " + ", ".join(missing)
        plugin_id = raw["id"]
        if not isinstance(plugin_id, str) or not _IDENTIFIER.fullmatch(plugin_id):
            return "id must be lowercase letters, digits, dots, dashes, or underscores"
        api_version = raw["api-version"]
        if not isinstance(api_version, int) or isinstance(api_version, bool):
            return "api-version must be an integer"
        if api_version != PLUGIN_API_VERSION:
            return f"requires plugin API {api_version}; this build provides {PLUGIN_API_VERSION}"
        return plugin_id, api_version

    @staticmethod
    def _text_fields(raw: Mapping[object, object]) -> dict[str, str] | str:
        """Validate every required text field."""
        text: dict[str, str] = {}
        for name in _REQUIRED_TEXT:
            value = raw[name]
            if not isinstance(value, str) or not value.strip():
                return f"{name} must be a non-empty text value"
            text[name] = value.strip()
        return text

    @staticmethod
    def _capabilities(raw: object) -> frozenset[str] | str:
        """Validate the declared capability labels."""
        if raw is None:
            return frozenset()
        if not isinstance(raw, list) or any(not isinstance(item, str) for item in raw):
            return "capabilities must be a list of text values"
        unknown = sorted(set(raw) - set(CAPABILITIES))
        if unknown:
            return "unknown capability: " + ", ".join(unknown)
        return frozenset(raw)

    @staticmethod
    def _entry(directory: pathlib.Path, entry: str) -> pathlib.Path | None:
        """Resolve an entry file that must stay inside the plugin directory."""
        path = (directory / entry).resolve()
        if not path.is_relative_to(directory.resolve()) or not path.is_file():
            return None
        return path

    @staticmethod
    def _import(
        directory: pathlib.Path,
        entry: pathlib.Path,
        manifest: PluginManifest,
    ) -> Plugin | str:
        """Import the entry module and return its PLUGIN object or a problem."""
        module_name = "cartapacio_local_" + re.sub(r"\W", "_", directory.name)
        spec = importlib.util.spec_from_file_location(module_name, entry)
        if spec is None or spec.loader is None:
            return "entry module could not be loaded"
        module = importlib.util.module_from_spec(spec)
        try:
            spec.loader.exec_module(module)
        except Exception as error:  # noqa: BLE001
            return f"entry module raised during import: {error}"
        plugin = getattr(module, "PLUGIN", None)
        if not isinstance(plugin, Plugin):
            return "entry module must define a Plugin as PLUGIN"
        if plugin.manifest.plugin_id != manifest.plugin_id:
            return "PLUGIN manifest identifier does not match plugin.yaml"
        return plugin

    @staticmethod
    def _contributions(plugin: Plugin, manifest: PluginManifest) -> list[str]:
        """Require a declared capability for every non-empty contribution."""
        problems: list[str] = []
        for capability, attribute in CAPABILITIES.items():
            if getattr(plugin, attribute) and capability not in manifest.capabilities:
                problems.append(f"missing declared capability: {capability}")
        return problems
