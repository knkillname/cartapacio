# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the per-user local plugin repository."""

import pathlib

import pytest
import yaml

from cartapacio.plugins.api import PLUGIN_API_VERSION
from cartapacio.plugins.local import LocalPluginError, LocalPluginRepository

pytestmark = pytest.mark.unit


class Plugins:
    """Write local plugin directories for tests."""

    VALID_PLUGIN = """
from cartapacio.plugins.api import FencedBlock, Plugin, PluginContext, PluginManifest


class Renderer:
    info_strings = frozenset({"alpha"})

    def render(self, block: FencedBlock, context: PluginContext) -> str:
        del context
        return f'<div class="alpha">{block.content}</div>'


PLUGIN = Plugin(
    manifest=PluginManifest(
        plugin_id="example",
        name="Example",
        version="1.0",
        author="Tester",
        capabilities=frozenset({"fenced-blocks"}),
    ),
    fenced_blocks=(Renderer(),),
)
"""

    @classmethod
    def write(  # noqa: PLR0913
        cls,
        root: pathlib.Path,
        directory: str = "example",
        *,
        plugin_id: str = "example",
        api_version: int = PLUGIN_API_VERSION,
        capabilities: object = ("fenced-blocks",),
        entry: str = "plugin.py",
        source: str | None = None,
        manifest_text: str | None = None,
    ) -> pathlib.Path:
        """Write one plugin directory and return it."""
        path = root / directory
        path.mkdir(parents=True)
        if manifest_text is None:
            manifest = {
                "id": plugin_id,
                "name": plugin_id.title(),
                "author": "Tester",
                "version": "1.0",
                "api-version": api_version,
                "description": "A test plugin",
                "entry": entry,
                "capabilities": list(capabilities) if isinstance(capabilities, tuple) else capabilities,
            }
            manifest_text = yaml.safe_dump(manifest, sort_keys=False)
        (path / "plugin.yaml").write_text(manifest_text, encoding="utf-8")
        generated = cls.VALID_PLUGIN.replace('plugin_id="example"', f'plugin_id="{plugin_id}"')
        (path / "plugin.py").write_text(
            source if source is not None else generated,
            encoding="utf-8",
        )
        return path


class TestDiscovery:
    """Discovery is stable, isolated, and validates every manifest."""

    def test_loads_a_valid_plugin(self, tmp_path: pathlib.Path) -> None:
        """A valid plugin becomes available with its manifest."""
        Plugins.write(tmp_path)
        repository = LocalPluginRepository(tmp_path)
        record = repository.discover()[0]
        assert record.valid
        assert record.plugin is None
        loaded = repository.load(record)
        assert loaded.available
        assert loaded.plugin_id == "example"
        assert loaded.manifest is not None
        assert loaded.manifest.author == "Tester"
        assert loaded.plugin is not None

    def test_discovery_does_not_execute_plugin_code(self, tmp_path: pathlib.Path) -> None:
        """A disabled plugin is not imported during discovery."""
        marker = tmp_path / "executed"
        source = f"from pathlib import Path\nPath({str(marker)!r}).write_text('ran')\n" + Plugins.VALID_PLUGIN
        Plugins.write(tmp_path, source=source)
        repository = LocalPluginRepository(tmp_path)
        record = repository.discover()[0]
        assert not marker.exists()
        repository.load(record)
        assert marker.exists()

    def test_missing_folder_is_empty(self, tmp_path: pathlib.Path) -> None:
        """An absent per-user folder has no plugins."""
        assert LocalPluginRepository(tmp_path / "missing").discover() == ()

    def test_rejects_a_different_api_version(self, tmp_path: pathlib.Path) -> None:
        """An incompatible API version is reported without importing."""
        Plugins.write(tmp_path, api_version=PLUGIN_API_VERSION + 1)
        record = LocalPluginRepository(tmp_path).discover()[0]
        assert not record.available
        assert any("requires plugin API" in problem for problem in record.problems)

    def test_rejects_an_unknown_capability(self, tmp_path: pathlib.Path) -> None:
        """Capabilities must come from the fixed vocabulary."""
        Plugins.write(tmp_path, capabilities=("remote-assets",))
        record = LocalPluginRepository(tmp_path).discover()[0]
        assert not record.available
        assert any("unknown capability" in problem for problem in record.problems)

    def test_rejects_an_undeclared_contribution(self, tmp_path: pathlib.Path) -> None:
        """A contribution needs its capability in the manifest."""
        Plugins.write(tmp_path, capabilities=())
        repository = LocalPluginRepository(tmp_path)
        record = repository.load(repository.discover()[0])
        assert not record.available
        assert any("missing declared capability: fenced-blocks" in problem for problem in record.problems)

    def test_rejects_an_entry_outside_the_directory(self, tmp_path: pathlib.Path) -> None:
        """An entry path cannot escape the plugin directory."""
        outside = tmp_path / "outside.py"
        outside.write_text(Plugins.VALID_PLUGIN, encoding="utf-8")
        Plugins.write(tmp_path, entry="../outside.py")
        record = LocalPluginRepository(tmp_path).discover()[0]
        assert not record.available
        assert any("entry must point" in problem for problem in record.problems)

    def test_rejects_a_missing_manifest(self, tmp_path: pathlib.Path) -> None:
        """A directory without a manifest is unavailable."""
        directory = tmp_path / "example"
        directory.mkdir()
        record = LocalPluginRepository(tmp_path).discover()[0]
        assert not record.available
        assert any("missing plugin.yaml" in problem for problem in record.problems)

    def test_rejects_bad_yaml(self, tmp_path: pathlib.Path) -> None:
        """Malformed YAML becomes a readable problem."""
        Plugins.write(tmp_path, manifest_text="id: [\n")
        record = LocalPluginRepository(tmp_path).discover()[0]
        assert not record.available
        assert any("cannot read plugin.yaml" in problem for problem in record.problems)

    def test_rejects_a_missing_field(self, tmp_path: pathlib.Path) -> None:
        """A manifest missing a required field is unavailable."""
        manifest = "id: example\nname: Example\nversion: '1.0'\napi-version: 1\nentry: plugin.py\n"
        Plugins.write(tmp_path, manifest_text=manifest)
        record = LocalPluginRepository(tmp_path).discover()[0]
        assert not record.available
        assert any("missing manifest field" in problem for problem in record.problems)

    def test_rejects_an_import_error(self, tmp_path: pathlib.Path) -> None:
        """An import failure becomes a diagnostic instead of a crash."""
        Plugins.write(tmp_path, source="raise RuntimeError('boom')\n")
        repository = LocalPluginRepository(tmp_path)
        record = repository.load(repository.discover()[0])
        assert not record.available
        assert any("raised during import" in problem for problem in record.problems)

    def test_rejects_a_mismatched_identifier(self, tmp_path: pathlib.Path) -> None:
        """The PLUGIN manifest must use the file's identifier."""
        Plugins.write(tmp_path, plugin_id="expected", source=Plugins.VALID_PLUGIN)
        repository = LocalPluginRepository(tmp_path)
        record = repository.load(repository.discover()[0])
        assert not record.available
        assert any("does not match plugin.yaml" in problem for problem in record.problems)

    def test_keeps_the_first_duplicate(self, tmp_path: pathlib.Path) -> None:
        """The first directory in stable order owns a duplicate identifier."""
        Plugins.write(tmp_path, directory="a", plugin_id="dupe")
        Plugins.write(tmp_path, directory="b", plugin_id="dupe")
        records = LocalPluginRepository(tmp_path).discover()
        assert records[0].valid
        assert records[0].directory.name == "a"
        assert not records[1].valid
        assert any("duplicate plugin identifier" in problem for problem in records[1].problems)

    def test_diagnostics_are_typed(self, tmp_path: pathlib.Path) -> None:
        """Each problem becomes an error diagnostic for the existing surface."""
        Plugins.write(tmp_path, api_version=PLUGIN_API_VERSION + 1)
        record = LocalPluginRepository(tmp_path).discover()[0]
        diagnostics = record.diagnostics
        assert diagnostics
        assert diagnostics[0].plugin_id == "example"
        assert diagnostics[0].level.value == "error"


class TestInstallation:
    """Install and remove copy and delete plugin directories safely."""

    def test_installs_and_lists(self, tmp_path: pathlib.Path) -> None:
        """A valid source directory is copied into the per-user folder."""
        source_root = tmp_path / "source"
        source = Plugins.write(source_root)
        root = tmp_path / "plugins"
        record = LocalPluginRepository(root).install(source)
        assert record.directory == root / "example"
        assert (root / "example" / "plugin.yaml").is_file()
        repository = LocalPluginRepository(root)
        assert repository.load(repository.discover()[0]).available

    def test_rejects_a_duplicate_install(self, tmp_path: pathlib.Path) -> None:
        """Installing the same identifier twice is refused."""
        source = Plugins.write(tmp_path / "source")
        repository = LocalPluginRepository(tmp_path / "plugins")
        repository.install(source)
        with pytest.raises(LocalPluginError) as captured:
            repository.install(source)
        assert "already installed" in str(captured.value)

    def test_rejects_an_invalid_source(self, tmp_path: pathlib.Path) -> None:
        """An invalid plugin directory cannot be installed."""
        source = Plugins.write(tmp_path / "source", api_version=PLUGIN_API_VERSION + 1)
        with pytest.raises(LocalPluginError) as captured:
            LocalPluginRepository(tmp_path / "plugins").install(source)
        assert "requires plugin API" in str(captured.value)

    def test_removes_a_plugin(self, tmp_path: pathlib.Path) -> None:
        """Removal deletes the plugin directory."""
        source = Plugins.write(tmp_path / "source")
        repository = LocalPluginRepository(tmp_path / "plugins")
        repository.install(source)
        repository.remove("example")
        assert not (tmp_path / "plugins" / "example").exists()
        assert repository.discover() == ()

    def test_rejects_an_unknown_removal(self, tmp_path: pathlib.Path) -> None:
        """Removing an absent plugin fails readably."""
        with pytest.raises(LocalPluginError) as captured:
            LocalPluginRepository(tmp_path / "plugins").remove("missing")
        assert "not installed" in str(captured.value)

    def test_rejects_an_unsafe_identifier(self, tmp_path: pathlib.Path) -> None:
        """Removal rejects path-like identifiers."""
        with pytest.raises(LocalPluginError) as captured:
            LocalPluginRepository(tmp_path / "plugins").remove("../escape")
        assert "invalid plugin identifier" in str(captured.value)

    def test_default_root_uses_xdg_data_home(
        self,
        tmp_path: pathlib.Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The documented per-user folder follows XDG_DATA_HOME."""
        monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
        assert LocalPluginRepository.default_root() == tmp_path / "cartapacio" / "plugins"
