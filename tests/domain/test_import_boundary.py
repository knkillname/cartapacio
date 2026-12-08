# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Dependency-boundary tests for the GTK-free domain package."""

import ast
import pathlib
import subprocess
import sys

import pytest

from cartapacio.domain.pages import slug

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
        package = pathlib.Path(slug.__file__).parents[1]
        imported: set[str] = set()
        for source in package.rglob("*.py"):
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
            "import cartapacio.domain.pages.slug\n"
            "import cartapacio.domain.pages.header\n"
            "import cartapacio.domain.pages.predicate\n"
            "import cartapacio.domain.pages.page\n"
            "import cartapacio.domain.vaults.order\n"
            "import cartapacio.domain.vaults.tree\n"
            "import cartapacio.domain.pages.repository\n"
            "import cartapacio.domain.links.scanner\n"
            "import cartapacio.domain.links.resolver\n"
            "import cartapacio.domain.links.rewriter\n"
            "import cartapacio.domain.search.index\n"
            "import cartapacio.domain.watch\n"
            "import cartapacio.application.vault\n"
            "import cartapacio.autosave\n"
            "import cartapacio.appearance\n"
            "import cartapacio.vault_settings\n"
            "import cartapacio.plugins.api\n"
            "import cartapacio.plugins.host\n"
            "import cartapacio.plugins.builtin\n"
            "import cartapacio.preview.renderer\n"
            "import cartapacio.infrastructure.atomic\n"
            "import cartapacio.infrastructure.filesystem.repository\n"
            "import cartapacio.infrastructure.markdown.scanner\n"
            "import cartapacio.infrastructure.sqlite.search\n"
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
