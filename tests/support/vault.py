# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Build disposable Wiki Folders for tests and copy checked-in fixtures."""

import pathlib
import shutil
import tempfile


class VaultBuilder:
    """Write a temporary Wiki Folder with deterministic page headers."""

    CONTENT_TYPE = "text/vnd.cartapacio.page+markdown"
    SCHEMA_VERSION = 1
    CREATED = "2026-01-01T00:00:00Z"

    def __init__(self, root: pathlib.Path | None = None) -> None:
        """Create a temporary vault unless a root is supplied."""
        self._temporary: tempfile.TemporaryDirectory[str] | None = None
        if root is None:
            self._temporary = tempfile.TemporaryDirectory()
            self._root = pathlib.Path(self._temporary.name)
        else:
            self._root = root

    @property
    def root(self) -> pathlib.Path:
        """Return the vault root."""
        return self._root

    def add_section(self, relative_path: str) -> pathlib.Path:
        """Create a section directory and return it."""
        path = self._path(relative_path)
        path.mkdir(parents=True, exist_ok=True)
        return path

    def add_page(
        self,
        slug: str,
        body: str = "",
        *,
        created: str = CREATED,
        schema_version: int = SCHEMA_VERSION,
        extra: tuple[str, ...] = (),
    ) -> pathlib.Path:
        """Write a valid page and return its path."""
        path = self._path(f"{slug}.md")
        path.parent.mkdir(parents=True, exist_ok=True)
        leaf = pathlib.PurePosixPath(slug).name
        lines = [
            "---",
            f"content-type: {self.CONTENT_TYPE}",
            f"schema-version: {schema_version}",
            f'created: "{created}"',
            *extra,
            "---",
            "",
            f"# {leaf}",
            "",
        ]
        if body:
            lines.extend([body.rstrip("\n"), ""])
        path.write_text("\n".join(lines), encoding="utf-8", newline="\n")
        return path

    def add_attachment(
        self,
        owner_slug: str,
        filename: str,
        data: bytes = b"",
    ) -> pathlib.Path:
        """Write an attachment inside a page namespace and return it."""
        path = self._path(f"{owner_slug}/{filename}")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return path

    def add_raw(self, relative_path: str, text: str) -> pathlib.Path:
        """Write exact content for invalid pages and return its path."""
        path = self._path(relative_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
        return path

    def close(self) -> None:
        """Remove the temporary vault created by the builder."""
        if self._temporary is not None:
            self._temporary.cleanup()
            self._temporary = None

    def _path(self, relative_path: str) -> pathlib.Path:
        """Resolve a path and reject escapes outside the vault root."""
        root = self._root.resolve()
        path = (root / relative_path).resolve()
        if not path.is_relative_to(root):
            msg = f"{relative_path!r} escapes the vault root"
            raise ValueError(msg)
        return path


class FixtureVaults:
    """Locate and copy the checked-in fixture Wiki Folders."""

    ROOT = pathlib.Path(__file__).resolve().parents[1] / "fixtures" / "vaults"

    @classmethod
    def path(cls, name: str) -> pathlib.Path:
        """Return the path of a checked-in fixture vault."""
        path = cls.ROOT / name
        if not path.is_dir():
            msg = f"unknown fixture vault {name!r}"
            raise FileNotFoundError(msg)
        return path

    @classmethod
    def copy(cls, name: str, destination: pathlib.Path) -> pathlib.Path:
        """Copy a checked-in fixture vault into a fresh destination."""
        shutil.copytree(cls.path(name), destination)
        return destination


class ExampleVaults:
    """Locate the checked-in user-facing example Wiki Folders."""

    ROOT = pathlib.Path(__file__).resolve().parents[2] / "examples"

    @classmethod
    def path(cls, name: str) -> pathlib.Path:
        """Return the path of a checked-in example Wiki Folder."""
        path = cls.ROOT / name
        if not path.is_dir():
            msg = f"unknown example vault {name!r}"
            raise FileNotFoundError(msg)
        return path
