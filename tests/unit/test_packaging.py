# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Packaging contract tests for the native Debian package."""

from __future__ import annotations

import pathlib
import re
import tomllib
import xml.etree.ElementTree as ET

from cartapacio import __about__

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEBIAN = ROOT / "debian"


def _stanzas(text: str) -> list[dict[str, str]]:
    """Parse Debian control stanzas into fields with joined continuations."""
    stanzas: list[dict[str, str]] = []
    for block in re.split(r"\n\s*\n", text.strip()):
        fields: dict[str, str] = {}
        current: str | None = None
        for line in block.splitlines():
            if line[:1] in {" ", "\t"} and current is not None:
                fields[current] = f"{fields[current]} {line.strip()}".strip()
            elif ":" in line:
                current, value = line.split(":", 1)
                current = current.strip()
                fields[current] = value.strip()
        if fields:
            stanzas.append(fields)
    return stanzas


def _dependency_names(value: str) -> set[str]:
    """Return package names from a comma-separated dependency field."""
    names: set[str] = set()
    for part in value.split(","):
        token = part.strip().split()[0] if part.strip() else ""
        if token:
            names.add(token.split(":")[0])
    return names


class TestDebianControl:
    """The source and binary control stanzas declare the release contract."""

    @staticmethod
    def _fields() -> tuple[dict[str, str], dict[str, str]]:
        stanzas = _stanzas((DEBIAN / "control").read_text(encoding="utf-8"))
        return stanzas[0], stanzas[1]

    def test_package_name_and_architecture(self) -> None:
        """The binary package is architecture-independent."""
        source, binary = self._fields()
        assert source["Source"] == "cartapacio"
        assert binary["Package"] == "cartapacio"
        assert binary["Architecture"] == "all"

    def test_build_dependencies(self) -> None:
        """The build uses debhelper, pybuild, Hatchling, and Python 3."""
        source, _binary = self._fields()
        names = _dependency_names(source["Build-Depends"])
        assert {
            "debhelper-compat",
            "dh-python",
            "pybuild-plugin-pyproject",
            "python3",
            "python3-hatchling",
            "python3-build",
        } <= names

    def test_runtime_dependencies(self) -> None:
        """Runtime dependencies come from Ubuntu packages."""
        _source, binary = self._fields()
        names = _dependency_names(binary["Depends"])
        assert {
            "libglib2.0-bin",
            "python3-gi",
            "python3-yaml",
            "python3-markdown-it",
            "gir1.2-gtk-4.0",
            "gir1.2-adw-1",
            "gir1.2-gtksource-5",
            "gir1.2-webkit-6.0",
            "gir1.2-spelling-1",
        } <= names

    def test_no_private_runtime(self) -> None:
        """The package does not declare a private virtualenv or bundled Python."""
        _source, binary = self._fields()
        text = " ".join(binary.values()).lower()
        for forbidden in ("virtualenv", "venv", "flatpak", "snap"):
            assert forbidden not in text


class TestVersionParity:
    """The application, changelog, and AppStream agree on one version."""

    def test_changelog_version(self) -> None:
        """The first changelog entry is the current application version."""
        first = (DEBIAN / "changelog").read_text(encoding="utf-8").splitlines()[0]
        match = re.fullmatch(r"cartapacio \(([^)]+)\) (\S+); urgency=(\w+)", first)
        assert match is not None
        assert match.group(1) == __about__.__version__

    def test_appstream_version(self) -> None:
        """The newest AppStream release matches the application version."""
        root = ET.parse(ROOT / "data" / "io.github.knkillname.Cartapacio.metainfo.xml").getroot()
        releases = root.findall("./releases/release")
        assert releases
        assert releases[-1].get("version") == __about__.__version__


class TestInstallManifest:
    """Every installed file exists and lands under a standard prefix."""

    def test_install_sources_and_destinations(self) -> None:
        """The manifest references real assets and /usr/share destinations."""
        lines = [
            line.strip()
            for line in (DEBIAN / "cartapacio.install").read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.lstrip().startswith("#")
        ]
        assert lines
        for line in lines:
            source, destination = line.split()
            assert list(ROOT.glob(source)), source
            assert destination.startswith("usr/share/")
            assert destination in {
                "usr/share/applications",
                "usr/share/metainfo",
                "usr/share/glib-2.0/schemas",
                "usr/share/icons/hicolor/scalable/apps",
                "usr/share/icons/hicolor/32x32/apps",
                "usr/share/icons/hicolor/64x64/apps",
                "usr/share/icons/hicolor/128x128/apps",
                "usr/share/icons/hicolor/256x256/apps",
            }


class TestBuildWiring:
    """The local CI and package commands stay separate and runnable."""

    def test_hatch_tasks(self) -> None:
        """CI runs checks and tests; package builds the .deb separately."""
        project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
        scripts = project["tool"]["hatch"]["envs"]["default"]["scripts"]
        assert "hatch check" in scripts["ci"]
        assert "hatch test --cover" in scripts["ci"]
        assert "dpkg-buildpackage" in scripts["package"]
        assert "mv ../cartapacio_* dist/" in scripts["package"]

    def test_rules_and_schema_hooks(self) -> None:
        """The rules use pybuild and the maintainer scripts compile schemas."""
        rules = (DEBIAN / "rules").read_text(encoding="utf-8")
        assert "--with python3" in rules
        assert "--buildsystem=pybuild" in rules
        assert "override_dh_auto_test:" in rules
        assert "SOURCE_DATE_EPOCH" in rules
        assert (DEBIAN / "rules").stat().st_mode & 0o111
        for hook in ("cartapacio.postinst", "cartapacio.postrm"):
            text = (DEBIAN / hook).read_text(encoding="utf-8")
            assert "glib-compile-schemas" in text
            assert "#DEBHELPER#" in text
