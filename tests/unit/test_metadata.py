# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the shipped application identity and metadata."""

import pathlib
import shutil
import xml.etree.ElementTree as ET
from configparser import RawConfigParser

from cartapacio import __about__
from cartapacio.app import CartapacioApplication


class MetadataChecker:
    """Check that all metadata files agree on one application identity."""

    def __init__(
        self,
        data_directory: pathlib.Path,
        application_id: str = __about__.APPLICATION_ID,
    ) -> None:
        """Store the data directory and the expected identifier."""
        self._directory = data_directory
        self._application_id = application_id

    def errors(self) -> list[str]:
        """Return one message per identity or format mismatch."""
        return [
            *self._schema_errors(),
            *self._desktop_errors(),
            *self._metainfo_errors(),
            *self._icon_errors(),
        ]

    def _schema_errors(self) -> list[str]:
        path = self._directory / f"{self._application_id}.gschema.xml"
        if not path.is_file():
            return [f"{path}: schema file is missing"]
        root = ET.parse(path).getroot()
        return [
            f"{path}: schema id {schema.get('id')!r} does not match {self._application_id!r}"
            for schema in root.findall("schema")
            if schema.get("id") != self._application_id
        ]

    def _desktop_errors(self) -> list[str]:
        path = self._directory / f"{self._application_id}.desktop"
        if not path.is_file():
            return [f"{path}: desktop entry is missing"]
        parser = RawConfigParser()
        parser.read(path)
        if not parser.has_section("Desktop Entry"):
            return [f"{path}: missing [Desktop Entry] section"]
        entry = parser["Desktop Entry"]
        errors = []
        icon = entry.get("icon", "")
        if icon != self._application_id:
            errors.append(f"{path}: icon {icon!r} does not match {self._application_id!r}")
        command = entry.get("exec", "").split()
        if not command or not command[0].endswith("cartapacio"):
            errors.append(f"{path}: Exec does not invoke cartapacio")
        return errors

    def _metainfo_errors(self) -> list[str]:
        path = self._directory / f"{self._application_id}.metainfo.xml"
        if not path.is_file():
            return [f"{path}: metainfo file is missing"]
        root = ET.parse(path).getroot()
        errors = []
        identifier = root.findtext("id")
        if identifier != self._application_id:
            errors.append(f"{path}: id {identifier!r} does not match {self._application_id!r}")
        expected_launchable = f"{self._application_id}.desktop"
        launchable = root.findtext("launchable")
        if launchable != expected_launchable:
            errors.append(f"{path}: launchable {launchable!r} does not match {expected_launchable!r}")
        return errors

    def _icon_errors(self) -> list[str]:
        directory = self._directory / "icons" / "hicolor" / "scalable" / "apps"
        errors = []
        for name in (
            f"{self._application_id}.svg",
            f"{self._application_id}-symbolic.svg",
        ):
            path = directory / name
            if not path.is_file():
                errors.append(f"{path}: icon file is missing")
                continue
            try:
                root = ET.parse(path).getroot()
            except ET.ParseError as error:
                errors.append(f"{path}: invalid SVG ({error})")
                continue
            if not root.tag.endswith("svg"):
                errors.append(f"{path}: root element is not svg")
        return errors


class TestMetadata:
    """The shipped data directory keeps one identity."""

    @staticmethod
    def _data_directory() -> pathlib.Path:
        """Return the repository data directory."""
        return pathlib.Path(__file__).resolve().parents[2] / "data"

    def test_application_object_uses_the_shared_identity(self) -> None:
        """The application object exposes the shared identifier."""
        assert CartapacioApplication.APPLICATION_ID == __about__.APPLICATION_ID

    def test_repository_metadata_is_consistent(self) -> None:
        """Every shipped metadata file uses the shared identity."""
        errors = MetadataChecker(self._data_directory()).errors()
        assert errors == [], "\n".join(errors)

    def test_reports_mismatched_desktop_identifier(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """A desktop entry with another icon name is reported."""
        data = self._copy(tmp_path)
        desktop = data / f"{__about__.APPLICATION_ID}.desktop"
        desktop.write_text(
            desktop.read_text().replace(
                __about__.APPLICATION_ID,
                "io.github.example.Wrong",
            )
        )
        errors = MetadataChecker(data).errors()
        assert any(str(desktop) in error for error in errors)

    def test_reports_mismatched_schema_identifier(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """A schema with another identifier is reported."""
        data = self._copy(tmp_path)
        schema = data / f"{__about__.APPLICATION_ID}.gschema.xml"
        schema.write_text(
            schema.read_text().replace(
                __about__.APPLICATION_ID,
                "io.github.example.Wrong",
            )
        )
        errors = MetadataChecker(data).errors()
        assert any(str(schema) in error for error in errors)

    def test_reports_mismatched_metainfo_identifier(
        self,
        tmp_path: pathlib.Path,
    ) -> None:
        """Metainfo with another identifier is reported."""
        data = self._copy(tmp_path)
        metainfo = data / f"{__about__.APPLICATION_ID}.metainfo.xml"
        metainfo.write_text(
            metainfo.read_text().replace(
                __about__.APPLICATION_ID,
                "io.github.example.Wrong",
            )
        )
        errors = MetadataChecker(data).errors()
        assert any(str(metainfo) in error for error in errors)

    def test_reports_missing_symbolic_icon(self, tmp_path: pathlib.Path) -> None:
        """A missing symbolic icon is reported."""
        data = self._copy(tmp_path)
        icon = data / "icons" / "hicolor" / "scalable" / "apps" / f"{__about__.APPLICATION_ID}-symbolic.svg"
        icon.unlink()
        errors = MetadataChecker(data).errors()
        assert any(str(icon) in error for error in errors)

    @staticmethod
    def _copy(tmp_path: pathlib.Path) -> pathlib.Path:
        """Copy the shipped data directory into a temporary location."""
        destination = tmp_path / "data"
        shutil.copytree(TestMetadata._data_directory(), destination)
        return destination
