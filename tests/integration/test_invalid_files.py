# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the scanner's invalid-file report."""

import pytest

from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from tests.support.vault import VaultBuilder

pytestmark = pytest.mark.integration

HEADER = (
    '---\ncontent-type: text/vnd.cartapacio.page+markdown\nschema-version: 1\ncreated: "2026-01-01T00:00:00Z"\n---\n\n'
)


class TestInvalidFiles:
    """The scanner explains why files are not pages."""

    def test_reports_invalid_slugs_and_headers(self, vault: VaultBuilder) -> None:
        """Invalid names, missing headers, and malformed YAML are reported."""
        vault.add_raw("My Page.md", HEADER + "# My Page\n")
        vault.add_raw("plain.md", "no header\n")
        vault.add_raw("malformed.md", "---\nnot: [valid\n---\n")
        vault.add_raw("good.md", HEADER + "# Good\n")
        tree = FileSystemPageRepository(vault.root).scan()
        reasons = {item.path.as_posix(): str(item.problem) for item in tree.ignored}
        assert reasons["My Page.md"] == "invalid-slug"
        assert reasons["plain.md"] == "missing-header"
        assert reasons["malformed.md"] == "malformed-header"
        assert "good.md" not in reasons
