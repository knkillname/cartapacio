# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the links debug command."""

from pathlib import Path

import pytest

from cartapacio.debug import DebugCommand
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.integration


class TestLinksCommand:
    """The links command resolves every link in the fixture."""

    def test_prints_resolved_links(
        self,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """Relative, root, reference, external, HTML, and broken links print."""
        status = DebugCommand().run(
            [
                "links",
                "--vault",
                str(FixtureVaults.path("links")),
            ],
        )
        captured = capsys.readouterr()
        assert status == 0
        assert captured.out == (
            "Nested/Child\n"
            "  ../Target.md -> page Target\n"
            "  /Target.md -> page Target\n"
            "Source\n"
            "  Target.md -> page Target\n"
            "  Target.md#section -> page Target\n"
            "  Target.md -> page Target\n"
            "  https://example.com -> external\n"
            "  assets/pic.png -> asset assets/pic.png\n"
            "  Target.md -> page Target\n"
            "  Nested/Child.md -> page Nested/Child\n"
            "  Target.md -> unmanaged html\n"
            "  assets/pic.png -> unmanaged html\n"
            "  Missing.md -> broken missing\n"
            "Target\n"
            "  (no links)\n"
        )
        assert captured.err == ""

    def test_rejects_a_missing_vault(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        """A missing vault exits non-zero for links too."""
        status = DebugCommand().run(
            ["links", "--vault", str(tmp_path / "missing")],
        )
        captured = capsys.readouterr()
        assert status == 1
        assert "not a directory" in captured.err
