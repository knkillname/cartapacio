# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for vault child ordering."""

import pytest

from cartapacio.domain.vaults.order import VaultOrdering

pytestmark = pytest.mark.domain


class TestVaultOrdering:
    """Child ordering is case-insensitive and deterministic."""

    def test_sorts_case_variants_with_a_stable_tie_break(self) -> None:
        """Names that collate equally keep a deterministic exact-text order."""
        assert VaultOrdering.sort(["roadmap", "Roadmap"]) == ["Roadmap", "roadmap"]

    def test_sorts_with_locale_collation(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """The sort key delegates to the active locale collation."""
        seen: list[str] = []

        def transform(value: str) -> str:
            seen.append(value)
            return value

        monkeypatch.setattr("locale.strxfrm", transform)
        assert VaultOrdering.sort(["beta", "Alpha"]) == ["Alpha", "beta"]
        assert seen == ["beta", "alpha"]

    def test_accepts_sorted_unique_names(self) -> None:
        """A sorted, duplicate-free group passes validation."""
        VaultOrdering.validate(["Alpha", "beta"])

    def test_rejects_unsorted_names(self) -> None:
        """A group in the wrong order is rejected."""
        with pytest.raises(ValueError, match="sorted"):
            VaultOrdering.validate(["beta", "Alpha"])

    def test_rejects_repeated_names(self) -> None:
        """A group with an exact duplicate is rejected."""
        with pytest.raises(ValueError, match="repeat"):
            VaultOrdering.validate(["Alpha", "Alpha"])
