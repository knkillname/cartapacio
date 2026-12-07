# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Order vault children with locale-aware, deterministic collation."""

from __future__ import annotations

import locale
from collections.abc import Iterable  # noqa: TC003


class VaultOrdering:
    """Build sort keys for names shown in the vault tree."""

    @staticmethod
    def key(text: str) -> tuple[str, str]:
        """Return a locale-aware case-insensitive key with a stable tie-break."""
        return (locale.strxfrm(text.casefold()), text)

    @classmethod
    def sort(cls, names: Iterable[str]) -> list[str]:
        """Return names sorted by the vault collation key."""
        return sorted(names, key=cls.key)

    @classmethod
    def validate(cls, names: Iterable[str]) -> None:
        """Require a child group to be sorted and free of repeated names."""
        sequence = list(names)
        if len(set(sequence)) != len(sequence):
            msg = "vault children must not repeat a name"
            raise ValueError(msg)
        if sequence != cls.sort(sequence):
            msg = "vault children must be sorted by locale-aware name"
            raise ValueError(msg)
