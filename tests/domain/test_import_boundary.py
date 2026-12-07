# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Dependency-boundary tests for the GTK-free domain package."""

import ast
import pathlib
import subprocess
import sys

import pytest

from cartapacio.domain import slug

pytestmark = pytest.mark.domain

FORBIDDEN_MODULES = {
    "gi",
    "Gtk",
    "Gdk",
    "Adw",
    "GLib",
    "Gio",
    "GObject",
    "Pango",
}


class TestDomainImportBoundary:
    """The domain layer never depends on GTK or Adwaita."""

    def test_source_does_not_import_gtk(self) -> None:
        """No domain module imports a GTK binding."""
        assert slug.__file__ is not None
        package = pathlib.Path(slug.__file__).parent
        imported: set[str] = set()
        for source in package.glob("*.py"):
            tree = ast.parse(source.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    imported.update(alias.name.split(".")[0] for alias in node.names)
                elif isinstance(node, ast.ImportFrom) and node.module is not None:
                    imported.add(node.module.split(".")[0])
        assert imported.isdisjoint(FORBIDDEN_MODULES), imported & FORBIDDEN_MODULES

    def test_importing_the_domain_does_not_load_gi(self) -> None:
        """A fresh process can import the domain without loading gi."""
        script = (
            "import sys\n"
            "import cartapacio.domain.slug\n"
            "import cartapacio.domain.page_header\n"
            "import cartapacio.domain.page_predicate\n"
            "import cartapacio.domain.page\n"
            "import cartapacio.domain.vault_order\n"
            "import cartapacio.domain.vault_tree\n"
            "import cartapacio.domain.page_repository\n"
            "import cartapacio.domain.link_scanner\n"
            "import cartapacio.domain.link_resolver\n"
            "import cartapacio.domain.link_rewriter\n"
            "import cartapacio.domain.search_index\n"
            "import cartapacio.domain.file_watcher\n"
            "import cartapacio.application.vault_operations\n"
            "import cartapacio.autosave\n"
            "import cartapacio.preview_renderer\n"
            "import cartapacio.infrastructure.atomic_write\n"
            "import cartapacio.infrastructure.filesystem_page_repository\n"
            "import cartapacio.infrastructure.markdown_link_scanner\n"
            "import cartapacio.infrastructure.sqlite_search_index\n"
            "import cartapacio.debug\n"
            "raise SystemExit(1 if 'gi' in sys.modules else 0)\n"
        )
        completed = subprocess.run(
            [sys.executable, "-c", script],
            capture_output=True,
            text=True,
            check=False,
        )
        assert completed.returncode == 0, completed.stderr
