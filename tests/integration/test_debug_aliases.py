# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the aliases debug command."""

from pathlib import Path

import pytest

from cartapacio.debug import DebugCommand
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration

EXPECTED = (
    "Aliases:\n"
    "  CollisionOne <- Shared\n"
    "  Target <- Home\n"
    "  Target <- Start\n"
    "Collisions:\n"
    "  Shared: CollisionOne, CollisionTwo\n"
    "Redirects:\n"
    "  Old -> Target\n"
    "Redirect Problems:\n"
    "  Broken: Redirect target 'Gone.md' does not exist\n"
    "  CycleA: Redirect loop: CycleA -> CycleB -> CycleA\n"
    "  CycleB: Redirect loop: CycleB -> CycleA -> CycleB\n"
)


class TestAliasesCommand:
    """The aliases command prints deterministic navigation data."""

    def test_prints_aliases_collisions_and_redirects(
        self,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """Aliases, collisions, redirects, and problems print in a fixed order."""
        builder = VaultBuilder()
        try:
            builder.add_page("Target", extra=("aliases: [Start, Home]",))
            builder.add_page("CollisionOne", extra=("aliases: [Shared]",))
            builder.add_page("CollisionTwo", extra=("aliases: [Shared]",))
            builder.add_page("Old", extra=("redirect: Target.md",))
            builder.add_page("Broken", extra=("redirect: Gone.md",))
            builder.add_page("CycleA", extra=("redirect: CycleB.md",))
            builder.add_page("CycleB", extra=("redirect: CycleA.md",))
            status = DebugCommand().run(
                ["aliases", "--vault", str(builder.root)],
            )
        finally:
            builder.close()
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == EXPECTED
        assert captured.err == ""

    def test_empty_vault_reports_none(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A vault without aliases or redirects prints explicit empty sections."""
        status = DebugCommand().run(["aliases", "--vault", str(tmp_path)])
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == (
            "Aliases:\n  (none)\nCollisions:\n  (none)\nRedirects:\n  (none)\nRedirect Problems:\n  (none)\n"
        )

    def test_rejects_a_missing_vault(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A missing vault exits non-zero."""
        status = DebugCommand().run(
            ["aliases", "--vault", str(tmp_path / "missing")],
        )
        captured = capsys.readouterr()
        assert status == 1
        assert "not a directory" in captured.err
