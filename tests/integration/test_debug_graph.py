# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the graph debug command."""

from pathlib import Path

import pytest

from cartapacio.debug import DebugCommand
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.integration

EXPECTED = (
    "Backlinks:\n"
    "  Nested/Child <- Source | collapsed | line 12 | [collapsed]: Nested/Child.md\n"
    "  Target <- Nested/Child | Target | line 4 | Relative link to [Target](../Target.md).\n"
    "  Target <- Source | Target | line 4 | Inline links: [Target](Target.md), [Fragment](Target.md#section),\n"
    "Wanted:\n"
    "  Missing.md\n"
    "    Source\n"
    "Orphaned:\n"
    "  Source\n"
)


class TestGraphCommand:
    """The graph command prints a deterministic graph."""

    def test_prints_backlinks_wanted_and_orphans(
        self,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """The fixture vault produces stable sections."""
        status = DebugCommand().run(
            ["graph", "--vault", str(FixtureVaults.path("links"))],
        )
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == EXPECTED
        assert captured.err == ""

    def test_rejects_a_missing_vault(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A missing vault exits non-zero for graph too."""
        status = DebugCommand().run(
            ["graph", "--vault", str(tmp_path / "missing")],
        )
        captured = capsys.readouterr()
        assert status == 1
        assert "not a directory" in captured.err
