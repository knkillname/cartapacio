# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Canonical page names, slugs, and vault-relative paths.

Page names are NFC strings made of Unicode letters, digits, and underscore.
Slugs compose page names into vault-relative page paths without a ``.md``
extension. Vault paths are pure POSIX paths that can never escape the vault
root.

Non-NFC page names are rejected rather than normalized. Callers normalize user
input before constructing a value object so a rename never changes a filesystem
path behind the caller's back.
"""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import Self, override


@dataclass(frozen=True, slots=True, order=True)
class PageName:
    """A validated leaf page name."""

    text: str
    """Canonical page name text."""

    def __post_init__(self) -> None:
        """Validate the page name."""
        if not self.text:
            msg = "page name must not be empty"
            raise ValueError(msg)
        if not unicodedata.is_normalized("NFC", self.text):
            msg = f"page name {self.text!r} is not NFC-normalized; normalize the input before creating a PageName"
            raise ValueError(msg)
        if not all(character == "_" or character.isalnum() for character in self.text):
            msg = f"page name {self.text!r} must contain only Unicode letters, digits, and underscore"
            raise ValueError(msg)

    @override
    def __str__(self) -> str:
        """Return the canonical page name text."""
        return self.text

    @property
    def collision_key(self) -> str:
        """Return a case-folded key for collision detection."""
        return self.text.casefold()


@dataclass(frozen=True, slots=True, order=True)
class Slug:
    """A validated vault-relative page path without the .md extension."""

    text: str
    """Canonical slug text."""

    def __post_init__(self) -> None:
        """Validate the slug and every one of its page-name segments."""
        if not self.text:
            msg = "slug must not be empty"
            raise ValueError(msg)
        if self.text.startswith("/") or self.text.endswith("/"):
            msg = f"slug {self.text!r} must not start or end with '/'"
            raise ValueError(msg)
        if self.text.endswith(".md"):
            msg = f"slug {self.text!r} must not include the '.md' extension"
            raise ValueError(msg)
        for segment in self.text.split("/"):
            if segment in {"", ".", ".."}:
                msg = f"slug {self.text!r} has an invalid segment {segment!r}"
                raise ValueError(msg)
            PageName(segment)

    @override
    def __str__(self) -> str:
        """Return the canonical slug text."""
        return self.text

    @property
    def leaf(self) -> PageName:
        """Return the final page name of the slug."""
        return PageName(self.text.rsplit("/", maxsplit=1)[-1])

    @property
    def display_name(self) -> PageName:
        """Return the name shown for the page."""
        return self.leaf

    @property
    def parent(self) -> Slug | None:
        """Return the parent slug, or none at the top level."""
        head, separator, _ = self.text.rpartition("/")
        return Slug(head) if separator else None

    @property
    def collision_key(self) -> str:
        """Return a case-folded key for collision detection."""
        return self.text.casefold()

    def child(self, name: PageName) -> Slug:
        """Return a slug for a page name inside this slug."""
        return Slug(f"{self.text}/{name.text}")

    @classmethod
    def from_page_path(cls, path: str) -> Self:
        """Build a slug from a page file path that ends with .md."""
        if not path.endswith(".md"):
            msg = f"page path {path!r} must end with '.md'"
            raise ValueError(msg)
        return cls(path.removesuffix(".md"))


@dataclass(frozen=True, slots=True, init=False)
class VaultPath:
    """A validated relative POSIX path inside the vault."""

    path: PurePosixPath
    """Canonical vault-relative path."""

    def __init__(self, value: str | PurePosixPath) -> None:
        """Validate and store a vault-relative path."""
        text = value.as_posix() if isinstance(value, PurePosixPath) else value
        if not text:
            msg = "vault path must not be empty"
            raise ValueError(msg)
        path = PurePosixPath(text)
        if path.is_absolute():
            msg = f"vault path {text!r} must be relative"
            raise ValueError(msg)
        if ".." in path.parts:
            msg = f"vault path {text!r} must not contain '..'"
            raise ValueError(msg)
        object.__setattr__(self, "path", path)

    @override
    def __str__(self) -> str:
        """Return the canonical POSIX text of the path."""
        return self.as_posix()

    @classmethod
    def root(cls) -> Self:
        """Return the vault root path."""
        return cls(".")

    @classmethod
    def from_slug(cls, slug: Slug) -> Self:
        """Return the Markdown file path for a page slug."""
        return cls(f"{slug.text}.md")

    @property
    def is_root(self) -> bool:
        """Return whether the path is the vault root."""
        return self.path == PurePosixPath(".")

    @property
    def parent(self) -> VaultPath | None:
        """Return the parent path, or none at the vault root."""
        return None if self.is_root else VaultPath(self.path.parent)

    @property
    def collision_key(self) -> str:
        """Return a case-folded key for collision detection."""
        return self.as_posix().casefold()

    def as_posix(self) -> str:
        """Return the path as a POSIX string."""
        return self.path.as_posix()

    def child(self, name: str) -> VaultPath:
        """Return a path for a child name inside this path."""
        if not name:
            msg = "vault path child name must not be empty"
            raise ValueError(msg)
        return VaultPath(self.path / name)
