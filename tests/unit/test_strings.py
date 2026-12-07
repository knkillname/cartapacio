# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Audit user-facing strings, icons, and styling conventions."""

from __future__ import annotations

import ast
import pathlib
import re

WINDOW = pathlib.Path("src/cartapacio/window.py")
GTK_SOURCES = (
    pathlib.Path("src/cartapacio/window.py"),
    pathlib.Path("src/cartapacio/editor/view.py"),
    pathlib.Path("src/cartapacio/preview/view.py"),
)
ALLOWED_CLASSES = {
    "boxed-list",
    "caption",
    "dim-label",
    "error",
    "navigation-sidebar",
    "suggested-action",
}
USER_FACING_ARGUMENTS = {
    "title",
    "label",
    "description",
    "tooltip_text",
    "placeholder_text",
    "body",
    "heading",
}


def source(path: pathlib.Path) -> str:
    """Read a source file."""
    return path.read_text(encoding="utf-8")


def docstring_nodes(tree: ast.AST) -> set[int]:
    """Return constant nodes that are docstrings."""
    result: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            body = node.body
            if (
                body
                and isinstance(body[0], ast.Expr)
                and isinstance(body[0].value, ast.Constant)
                and isinstance(body[0].value.value, str)
            ):
                result.add(id(body[0].value))
    return result


def user_strings(tree: ast.AST) -> list[str]:
    """Collect likely user-facing string literals."""
    skip = docstring_nodes(tree)
    found: list[str] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Constant) or id(node) in skip:
            continue
        if isinstance(node.value, str) and node.value:
            if re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)+", node.value):
                continue
            found.append(node.value)
    return found


class TestStrings:
    """Language and style stay consistent with the HIG."""

    def test_no_technical_terms_in_user_strings(self) -> None:
        """The UI avoids 'vault' and 'slug'."""
        for value in user_strings(ast.parse(source(WINDOW))):
            lowered = value.casefold()
            assert "vault" not in lowered, value
            assert "slug" not in lowered, value

    def test_menu_actions_that_need_input_use_ellipsis(self) -> None:
        """Menu items that open a dialog end with an ellipsis."""
        tree = ast.parse(source(WINDOW))
        labels: list[str] = []
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            if not isinstance(node.func, ast.Attribute):
                continue
            if node.func.attr not in {"append", "append_item"}:
                continue
            if not node.args or not isinstance(node.args[0], ast.Constant):
                continue
            label = node.args[0].value
            if isinstance(label, str):
                labels.append(label)
        required = [
            "New Page…",
            "New Child Page…",
            "Rename…",
            "Move…",
            "Add Attachment…",
            "Delete…",
            "Rename Section…",
            "Move Section…",
            "Delete Section…",
        ]
        for label in required:
            assert label in labels

    def test_icon_names_are_symbolic(self) -> None:
        """Every GTK icon name uses the symbolic convention."""
        for path in GTK_SOURCES:
            text = source(path)
            names = re.findall(r'icon_name="([^"]+)"', text)
            names += re.findall(r'new_from_icon_name\("([^"]+)"', text)
            for name in names:
                assert name.endswith("-symbolic"), (path, name)

    def test_no_hard_coded_fonts_in_gtk_widgets(self) -> None:
        """GTK widgets inherit Adwaita typography."""
        for path in GTK_SOURCES:
            text = source(path)
            assert "font-family" not in text
            assert "font-size" not in text

    def test_only_standard_css_classes(self) -> None:
        """Custom CSS classes are limited to standard Adwaita names."""
        text = source(WINDOW)
        for name in re.findall(r'add_css_class\("([^"]+)"\)', text):
            assert name in ALLOWED_CLASSES, name
