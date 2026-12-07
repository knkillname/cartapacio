# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the VaultBuilder test helper."""

import pathlib

import pytest

from tests.support.vault import FixtureVaults, VaultBuilder


class TestVaultBuilder:
    """A builder writes deterministic pages, sections, and attachments."""

    def test_add_page_writes_contract_header_and_body(self) -> None:
        """A page contains the header, H1, and body in that order."""
        builder = VaultBuilder()
        try:
            path = builder.add_page("Projects/Notes", body="Some body.")
            text = path.read_text(encoding="utf-8")
            assert path == builder.root / "Projects" / "Notes.md"
            assert text.startswith(
                "---\n"
                f"content-type: {VaultBuilder.CONTENT_TYPE}\n"
                f"schema-version: {VaultBuilder.SCHEMA_VERSION}\n"
                f'created: "{VaultBuilder.CREATED}"\n'
                "---\n"
                "\n"
                "# Notes\n"
                "\n",
            )
            assert text.endswith("Some body.\n")
        finally:
            builder.close()

    def test_add_page_accepts_header_overrides(self) -> None:
        """Callers can override the schema version and created timestamp."""
        builder = VaultBuilder()
        try:
            path = builder.add_page(
                "Home",
                created="2030-05-06T07:08:09Z",
                schema_version=2,
            )
            text = path.read_text(encoding="utf-8")
            assert 'created: "2030-05-06T07:08:09Z"' in text
            assert "schema-version: 2" in text
        finally:
            builder.close()

    def test_add_section_creates_a_directory(self) -> None:
        """A section is an empty directory."""
        builder = VaultBuilder()
        try:
            path = builder.add_section("Projects/Design")
            assert path.is_dir()
            assert path == builder.root / "Projects" / "Design"
        finally:
            builder.close()

    def test_add_attachment_writes_bytes_inside_a_namespace(self) -> None:
        """An attachment is written under the owner page namespace."""
        builder = VaultBuilder()
        try:
            builder.add_page("w")
            data = b"\x89PNG\r\n\x1a\n"
            path = builder.add_attachment("w", "diagram.png", data)
            assert path == builder.root / "w" / "diagram.png"
            assert path.read_bytes() == data
        finally:
            builder.close()

    def test_add_raw_preserves_invalid_content(self) -> None:
        """Raw content is written exactly for invalid-file tests."""
        builder = VaultBuilder()
        try:
            text = "---\nschema-version: [1\n---\n"
            path = builder.add_raw("malformed.md", text)
            assert path.read_text(encoding="utf-8") == text
        finally:
            builder.close()

    def test_paths_that_escape_the_root_are_rejected(self) -> None:
        """The builder refuses paths outside its vault root."""
        builder = VaultBuilder()
        try:
            with pytest.raises(ValueError, match="escapes the vault root"):
                builder.add_raw("../outside.md", "no")
            assert not (builder.root.parent / "outside.md").exists()
        finally:
            builder.close()

    def test_close_removes_the_temporary_root(self) -> None:
        """Closing a temporary builder removes its vault."""
        builder = VaultBuilder()
        root = builder.root
        assert root.is_dir()
        builder.close()
        assert not root.exists()

    def test_injected_root_is_not_removed(self, tmp_path: pathlib.Path) -> None:
        """A caller-owned root survives close."""
        builder = VaultBuilder(tmp_path)
        builder.add_page("Home")
        builder.close()
        assert (tmp_path / "Home.md").is_file()


class TestVaultFixtures:
    """Shared fixtures provide isolated vaults and fixture copies."""

    def test_vault_fixture_provides_a_temporary_root(
        self,
        vault: VaultBuilder,
    ) -> None:
        """The vault fixture yields a usable builder."""
        assert vault.root.is_dir()
        assert vault.add_page("Home").is_file()

    def test_copy_helper_copies_a_fixture_tree(
        self,
        tmp_path: pathlib.Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """The copy helper duplicates a fixture source into a new root."""
        source_root = tmp_path / "source-root"
        source = source_root / "sample"
        source.mkdir(parents=True)
        (source / "Home.md").write_text("content", encoding="utf-8")
        monkeypatch.setattr(FixtureVaults, "ROOT", source_root)
        destination = FixtureVaults.copy("sample", tmp_path / "copy")
        assert (destination / "Home.md").read_text(encoding="utf-8") == "content"
