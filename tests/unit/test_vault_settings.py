# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the visible per-vault settings file."""

import pathlib

import pytest
import yaml

from cartapacio.appearance import Appearance
from cartapacio.vaultsettings import (
    MAX_SETTINGS_BYTES,
    SUPPORTED_SCHEMA_VERSION,
    VaultSettingsFile,
    VaultSettingsProblem,
)

pytestmark = pytest.mark.unit


class TestVaultSettingsLoading:
    """The loader is safe, typed, and never blocks a vault."""

    def test_missing_file_uses_defaults(self, tmp_path: pathlib.Path) -> None:
        """A vault without settings has no warnings."""
        loaded = VaultSettingsFile.for_vault(tmp_path).load()
        assert loaded.settings.schema_version == SUPPORTED_SCHEMA_VERSION
        assert loaded.settings.appearance is None
        assert loaded.warnings == ()

    def test_valid_appearance_override(self, tmp_path: pathlib.Path) -> None:
        """A documented appearance value becomes an override."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("schema-version: 1\nappearance: dark\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.appearance is Appearance.DARK
        assert loaded.warnings == ()

    def test_missing_schema_version_warns(self, tmp_path: pathlib.Path) -> None:
        """A file without a schema version falls back safely."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("appearance: dark\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.appearance is None
        assert loaded.warnings[0].problem is VaultSettingsProblem.MISSING_FIELD

    def test_malformed_yaml_warns(self, tmp_path: pathlib.Path) -> None:
        """Invalid YAML returns defaults and a readable warning."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("appearance: [\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.appearance is None
        assert loaded.warnings[0].problem is VaultSettingsProblem.MALFORMED

    def test_non_mapping_warns(self, tmp_path: pathlib.Path) -> None:
        """A list is not a settings mapping."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("- one\n- two\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.warnings[0].problem is VaultSettingsProblem.MALFORMED

    def test_unsupported_schema_warns(self, tmp_path: pathlib.Path) -> None:
        """A newer schema is not applied."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            f"schema-version: {SUPPORTED_SCHEMA_VERSION + 1}\nappearance: dark\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.appearance is None
        assert loaded.warnings[0].problem is VaultSettingsProblem.UNSUPPORTED_VERSION

    def test_invalid_appearance_warns(self, tmp_path: pathlib.Path) -> None:
        """An unknown appearance value falls back to the app default."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("schema-version: 1\nappearance: sepia\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.appearance is None
        assert loaded.warnings[0].problem is VaultSettingsProblem.INVALID_FIELD

    def test_invalid_schema_type_warns(self, tmp_path: pathlib.Path) -> None:
        """A boolean or text schema version is invalid."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("schema-version: true\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.warnings[0].problem is VaultSettingsProblem.INVALID_FIELD

    def test_oversized_file_warns(self, tmp_path: pathlib.Path) -> None:
        """A file larger than the limit falls back safely."""
        path = tmp_path / "cartapacio.yaml"
        path.write_bytes(b"#" * (MAX_SETTINGS_BYTES + 1))
        loaded = VaultSettingsFile(path).load()
        assert loaded.warnings[0].problem is VaultSettingsProblem.TOO_LARGE


class TestVaultSettingsWriting:
    """Writes merge into the user's file and preserve unknown keys."""

    def test_unknown_keys_survive_a_write(self, tmp_path: pathlib.Path) -> None:
        """A write keeps keys the application does not understand."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nfuture-setting: keep-me\nnested:\n  key: value\n",
            encoding="utf-8",
        )
        settings = VaultSettingsFile(path)
        settings.write_appearance(Appearance.DARK)
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert data["appearance"] == "dark"
        assert data["future-setting"] == "keep-me"
        assert data["nested"] == {"key": "value"}
        assert next(iter(data)) == "schema-version"

    def test_clearing_appearance_removes_only_that_key(self, tmp_path: pathlib.Path) -> None:
        """Clearing an override keeps the rest of the file."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nappearance: light\nfuture-setting: keep-me\n",
            encoding="utf-8",
        )
        VaultSettingsFile(path).write_appearance(None)
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert "appearance" not in data
        assert data["future-setting"] == "keep-me"

    def test_high_churn_state_is_not_written(self, tmp_path: pathlib.Path) -> None:
        """A settings write never adds window or session state."""
        path = tmp_path / "cartapacio.yaml"
        VaultSettingsFile(path).write_appearance(Appearance.LIGHT)
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert data == {"schema-version": 1, "appearance": "light"}
        assert "window-width" not in data
        assert "expanded-sections" not in data
        assert "last-vault" not in data


class TestPluginSelection:
    """Plugin enablement is stored per vault and tolerates bad entries."""

    def test_disabled_plugins_load(self, tmp_path: pathlib.Path) -> None:
        """A disabled list becomes a frozenset."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  disabled:\n    - math\n    - mermaid\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.disabled_plugins == frozenset({"math", "mermaid"})
        assert loaded.warnings == ()

    def test_absent_plugins_section_enables_everything(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """No plugins section means no disabled identifiers."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("schema-version: 1\n", encoding="utf-8")
        assert VaultSettingsFile(path).load().settings.disabled_plugins == frozenset()

    def test_malformed_plugins_section_warns(self, tmp_path: pathlib.Path) -> None:
        """A non-mapping plugins section falls back to all enabled."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("schema-version: 1\nplugins: [math]\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.disabled_plugins == frozenset()
        assert loaded.warnings[0].problem is VaultSettingsProblem.INVALID_FIELD

    def test_non_string_entries_are_ignored(self, tmp_path: pathlib.Path) -> None:
        """Numbers are skipped while valid identifiers still apply."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  disabled:\n    - math\n    - 42\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.disabled_plugins == frozenset({"math"})
        assert "must be strings" in loaded.warnings[0].message

    def test_write_preserves_unknown_plugin_subkeys(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """Unknown plugin options survive a disabled-list write."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  options:\n    theme: forest\n  disabled:\n    - old\n",
            encoding="utf-8",
        )
        VaultSettingsFile(path).write_disabled_plugins(frozenset({"math"}))
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert data["plugins"]["disabled"] == ["math"]
        assert data["plugins"]["options"] == {"theme": "forest"}

    def test_clearing_the_list_removes_the_disabled_key(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """An empty selection leaves other plugin options intact."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  disabled:\n    - math\n  options:\n    theme: forest\n",
            encoding="utf-8",
        )
        VaultSettingsFile(path).write_disabled_plugins(frozenset())
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert "disabled" not in data["plugins"]
        assert data["plugins"]["options"] == {"theme": "forest"}


class TestLocalPluginSelection:
    """Local plugins are enabled per vault and disabled by default."""

    def test_absent_enabled_list_keeps_local_plugins_off(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """A vault without an enabled list has no local plugins enabled."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text("schema-version: 1\n", encoding="utf-8")
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.enabled_plugins == frozenset()
        assert loaded.warnings == ()

    def test_enabled_plugins_load(self, tmp_path: pathlib.Path) -> None:
        """An enabled list becomes a frozenset."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  enabled:\n    - example\n    - extra\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.enabled_plugins == frozenset({"example", "extra"})
        assert loaded.warnings == ()

    def test_disabled_and_enabled_lists_coexist(self, tmp_path: pathlib.Path) -> None:
        """Both plugin lists load from the same section."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  disabled: [math]\n  enabled: [example]\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.disabled_plugins == frozenset({"math"})
        assert loaded.settings.enabled_plugins == frozenset({"example"})

    def test_non_list_enabled_warns(self, tmp_path: pathlib.Path) -> None:
        """A scalar enabled value falls back to no local plugins."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  enabled: example\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.enabled_plugins == frozenset()
        assert loaded.warnings[0].problem is VaultSettingsProblem.INVALID_FIELD

    def test_non_string_enabled_entries_are_ignored(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """Valid identifiers survive while numbers are reported."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  enabled:\n    - example\n    - 42\n",
            encoding="utf-8",
        )
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.enabled_plugins == frozenset({"example"})
        assert "must be strings" in loaded.warnings[0].message

    def test_write_enabled_preserves_disabled_and_unknown_keys(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """Writing the enabled list leaves the rest of the file alone."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nfuture: keep\nplugins:\n  disabled: [math]\n  options:\n    theme: forest\n",
            encoding="utf-8",
        )
        VaultSettingsFile(path).write_enabled_plugins(frozenset({"example"}))
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert data["future"] == "keep"
        assert data["plugins"]["disabled"] == ["math"]
        assert data["plugins"]["enabled"] == ["example"]
        assert data["plugins"]["options"] == {"theme": "forest"}

    def test_clearing_enabled_keeps_disabled(self, tmp_path: pathlib.Path) -> None:
        """Clearing the enabled list leaves the disabled list intact."""
        path = tmp_path / "cartapacio.yaml"
        path.write_text(
            "schema-version: 1\nplugins:\n  disabled: [math]\n  enabled: [example]\n",
            encoding="utf-8",
        )
        VaultSettingsFile(path).write_enabled_plugins(frozenset())
        loaded = VaultSettingsFile(path).load()
        assert loaded.settings.enabled_plugins == frozenset()
        assert loaded.settings.disabled_plugins == frozenset({"math"})
