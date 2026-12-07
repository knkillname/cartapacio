# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Unit tests for the shipped application identity and metadata."""

import pathlib
import shutil
import struct
import xml.etree.ElementTree as ET
from configparser import RawConfigParser, SectionProxy
from urllib.parse import urlparse

from cartapacio import __about__
from cartapacio.app import CartapacioApplication

ICON_SIZES = (32, 64, 128, 256)
SCREENSHOT_SIZE = (1280, 720)


def png_size(path: pathlib.Path) -> tuple[int, int] | None:
    """Return a PNG's pixel size, or None when the file is not a PNG."""
    header = path.read_bytes()[:24]
    if header[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", header[16:24])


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
            *self._screenshot_errors(),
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
        return [
            *self._desktop_identity_errors(path, entry),
            *self._desktop_presentation_errors(path, entry),
        ]

    def _desktop_identity_errors(
        self,
        path: pathlib.Path,
        entry: SectionProxy,
    ) -> list[str]:
        """Check launch and window-class identity."""
        errors = []
        icon = entry.get("icon", "")
        if icon != self._application_id:
            errors.append(f"{path}: icon {icon!r} does not match {self._application_id!r}")
        command = entry.get("exec", "").split()
        if not command or not command[0].endswith("cartapacio"):
            errors.append(f"{path}: Exec does not invoke cartapacio")
        if entry.get("startupwmclass") != self._application_id:
            errors.append(f"{path}: StartupWMClass must match {self._application_id!r}")
        return errors

    @staticmethod
    def _desktop_presentation_errors(
        path: pathlib.Path,
        entry: SectionProxy,
    ) -> list[str]:
        """Check the names and categories shown in application menus."""
        errors = []
        if entry.get("name") != "Cartapacio":
            errors.append(f"{path}: Name must be 'Cartapacio'")
        if not entry.get("genericname"):
            errors.append(f"{path}: GenericName is required")
        if not entry.get("comment"):
            errors.append(f"{path}: Comment is required")
        categories = [value for value in entry.get("categories", "").split(";") if value]
        if "Utility" not in categories or "TextEditor" not in categories:
            errors.append(f"{path}: Categories must include Utility and TextEditor")
        if not entry.get("keywords"):
            errors.append(f"{path}: Keywords are required")
        if entry.get("startupnotify", "").casefold() != "true":
            errors.append(f"{path}: StartupNotify must be true")
        return errors

    def _metainfo_errors(self) -> list[str]:
        path = self._directory / f"{self._application_id}.metainfo.xml"
        if not path.is_file():
            return [f"{path}: metainfo file is missing"]
        root = ET.parse(path).getroot()
        return [
            *self._metainfo_identity_errors(path, root),
            *self._metainfo_presentation_errors(path, root),
            *self._release_errors(path, root),
            *self._desktop_consistency_errors(path, root),
        ]

    def _metainfo_identity_errors(
        self,
        path: pathlib.Path,
        root: ET.Element,
    ) -> list[str]:
        """Check the identifier, launchable, licenses, and developer."""
        errors = []
        identifier = root.findtext("id")
        if identifier != self._application_id:
            errors.append(f"{path}: id {identifier!r} does not match {self._application_id!r}")
        expected_launchable = f"{self._application_id}.desktop"
        launchable = root.findtext("launchable")
        if launchable != expected_launchable:
            errors.append(f"{path}: launchable {launchable!r} does not match {expected_launchable!r}")
        if root.findtext("metadata_license") != "MIT":
            errors.append(f"{path}: metadata_license must be MIT")
        if root.findtext("project_license") != "MIT":
            errors.append(f"{path}: project_license must be MIT")
        developer = root.find("developer")
        if developer is None or developer.get("id") != "io.github.knkillname":
            errors.append(f"{path}: developer id must be 'io.github.knkillname'")
        elif not (developer.findtext("name") or "").strip():
            errors.append(f"{path}: developer name is required")
        return errors

    @staticmethod
    def _metainfo_presentation_errors(
        path: pathlib.Path,
        root: ET.Element,
    ) -> list[str]:
        """Check summary, rating, URLs, categories, and keywords."""
        errors = []
        summary = root.findtext("summary")
        if not summary or len(summary) < 10:
            errors.append(f"{path}: summary is missing or too short")
        rating = root.find("content_rating")
        if rating is None or rating.get("type") != "oars-1.1":
            errors.append(f"{path}: content_rating must be oars-1.1")
        urls = {url.get("type"): url.text for url in root.findall("url")}
        errors.extend(
            f"{path}: missing {url_type} URL" for url_type in ("homepage", "bugtracker") if not urls.get(url_type)
        )
        categories = [category.text for category in root.findall("categories/category")]
        if "Utility" not in categories or "TextEditor" not in categories:
            errors.append(f"{path}: categories must include Utility and TextEditor")
        keywords = [keyword.text for keyword in root.findall("keywords/keyword")]
        if not keywords:
            errors.append(f"{path}: keywords are required")
        return errors

    @staticmethod
    def _release_errors(path: pathlib.Path, root: ET.Element) -> list[str]:
        """Check that releases exist and match the package version."""
        releases = root.findall("releases/release")
        if not releases:
            return [f"{path}: at least one release is required"]
        latest = releases[0]
        errors = []
        if latest.get("version") != __about__.__version__:
            errors.append(
                f"{path}: latest release {latest.get('version')!r} does not match "
                f"package version {__about__.__version__!r}",
            )
        if not latest.get("date"):
            errors.append(f"{path}: latest release date is required")
        description = latest.find("description")
        if description is None or not "".join(description.itertext()).strip():
            errors.append(f"{path}: latest release description is required")
        return errors

    def _desktop_consistency_errors(
        self,
        path: pathlib.Path,
        root: ET.Element,
    ) -> list[str]:
        """Check that the desktop entry and metainfo describe the same app."""
        desktop = self._directory / f"{self._application_id}.desktop"
        if not desktop.is_file():
            return []
        parser = RawConfigParser()
        parser.read(desktop)
        entry = parser["Desktop Entry"]
        errors = []
        if entry.get("name") != root.findtext("name"):
            errors.append(f"{path}: name does not match the desktop entry")
        if entry.get("comment") != root.findtext("summary"):
            errors.append(f"{path}: summary does not match the desktop Comment")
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
        for size in ICON_SIZES:
            path = self._directory / "icons" / "hicolor" / f"{size}x{size}" / "apps" / f"{self._application_id}.png"
            if not path.is_file():
                errors.append(f"{path}: icon file is missing")
                continue
            actual = png_size(path)
            if actual != (size, size):
                errors.append(f"{path}: expected {size}x{size}, found {actual}")
        return errors

    def _screenshot_errors(self) -> list[str]:
        path = self._directory / f"{self._application_id}.metainfo.xml"
        root = ET.parse(path).getroot()
        screenshots = root.findall("screenshots/screenshot")
        if not screenshots:
            return [f"{path}: at least one screenshot is required"]
        errors = []
        if not any(screenshot.get("type") == "default" for screenshot in screenshots):
            errors.append(f"{path}: a default screenshot is required")
        for screenshot in screenshots:
            image = screenshot.find("image[@type='source']")
            if image is None or not image.text:
                errors.append(f"{path}: every screenshot needs a source image")
                continue
            name = pathlib.PurePosixPath(urlparse(image.text).path).name
            local = self._directory / "screenshots" / name
            if not local.is_file():
                errors.append(f"{local}: screenshot file is missing")
                continue
            if png_size(local) != SCREENSHOT_SIZE:
                errors.append(f"{local}: expected {SCREENSHOT_SIZE} pixels")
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
            ),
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
            ),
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
            ),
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

    def test_reports_missing_hicolor_size(self, tmp_path: pathlib.Path) -> None:
        """A missing raster icon size is reported."""
        data = self._copy(tmp_path)
        icon = data / "icons" / "hicolor" / "64x64" / "apps" / f"{__about__.APPLICATION_ID}.png"
        icon.unlink()
        errors = MetadataChecker(data).errors()
        assert any(str(icon) in error for error in errors)

    def test_reports_missing_screenshot(self, tmp_path: pathlib.Path) -> None:
        """A missing screenshot asset is reported."""
        data = self._copy(tmp_path)
        screenshot = data / "screenshots" / "cartapacio-main.png"
        screenshot.unlink()
        errors = MetadataChecker(data).errors()
        assert any(str(screenshot) in error for error in errors)

    def test_reports_release_version_mismatch(self, tmp_path: pathlib.Path) -> None:
        """A release that disagrees with the package version is reported."""
        data = self._copy(tmp_path)
        metainfo = data / f"{__about__.APPLICATION_ID}.metainfo.xml"
        metainfo.write_text(
            metainfo.read_text().replace(
                f'version="{__about__.__version__}"',
                'version="9.9.9"',
            ),
        )
        errors = MetadataChecker(data).errors()
        assert any("does not match package version" in error for error in errors)

    @staticmethod
    def _copy(tmp_path: pathlib.Path) -> pathlib.Path:
        """Copy the shipped data directory into a temporary location."""
        destination = tmp_path / "data"
        shutil.copytree(TestMetadata._data_directory(), destination)
        return destination
