# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests that run the external metadata validators."""

import pathlib
import shutil
import subprocess

import pytest

from cartapacio import __about__


class MetadataCopy:
    """A temporary copy of the shipped data directory."""

    def __init__(self, tmp_path: pathlib.Path) -> None:
        """Copy the repository data directory into the test directory."""
        repository = pathlib.Path(__file__).resolve().parents[2]
        self.directory = tmp_path / "data"
        shutil.copytree(repository / "data", self.directory)

    def path(self, name: str) -> pathlib.Path:
        """Return a file inside the copied data directory."""
        return self.directory / name


class ExternalValidator:
    """Run one external metadata tool against a temporary copy."""

    def __init__(self, executable: str) -> None:
        """Store the executable name."""
        self._executable = executable

    def run(self, *arguments: str) -> None:
        """Run the tool and require a clean exit status."""
        executable = shutil.which(self._executable)
        if executable is None:
            pytest.skip(f"{self._executable} is not installed")
        result = subprocess.run(
            [executable, *arguments],
            capture_output=True,
            text=True,
            check=False,
        )
        assert result.returncode == 0, result.stderr or result.stdout


class TestMetadataValidation:
    """The shipped metadata passes the host validators."""

    def test_schema_compiles(self, tmp_path: pathlib.Path) -> None:
        """glib-compile-schemas accepts the schema in strict mode."""
        data = MetadataCopy(tmp_path)
        ExternalValidator("glib-compile-schemas").run(
            "--strict",
            str(data.directory),
        )

    def test_desktop_entry_is_valid(self, tmp_path: pathlib.Path) -> None:
        """desktop-file-validate accepts the desktop entry."""
        data = MetadataCopy(tmp_path)
        desktop = data.path(f"{__about__.APPLICATION_ID}.desktop")
        ExternalValidator("desktop-file-validate").run(str(desktop))

    def test_metainfo_is_valid(self, tmp_path: pathlib.Path) -> None:
        """The AppStream validator accepts the metainfo without network access."""
        data = MetadataCopy(tmp_path)
        metainfo = data.path(f"{__about__.APPLICATION_ID}.metainfo.xml")
        ExternalValidator("appstreamcli").run("validate", "--no-net", str(metainfo))
