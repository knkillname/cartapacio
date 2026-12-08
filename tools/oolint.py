# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
# ruff: noqa: T201
"""Enforce the project's object-oriented module conventions.

Module-level code is limited to imports, constants, docstrings, class
definitions, ``if TYPE_CHECKING`` imports, and the ``if __name__ == "__main__"``
dispatch. Behavior belongs in classes.

Module names must not contain underscores. Dunder modules such as ``__init__.py``
and pytest files named ``test_*.py`` are the only exceptions.

Tests are excluded by default because pytest discovers fixtures and some helper
hooks as module-level functions. Pass paths explicitly to inspect other trees.
"""

from __future__ import annotations

import argparse
import ast
import pathlib
import re
from dataclasses import dataclass

DEFAULT_PATHS = ("src", "tools")
"""Source trees checked when no path is supplied."""

CONSTANT_NAME = re.compile(r"^_?[A-Z][A-Z0-9_]*$")
"""Accepted module-level constant names."""

SPECIAL_ASSIGNMENTS = frozenset({"__all__", "__version__"})
"""Dunder assignments that are still declarations rather than behavior."""


@dataclass(frozen=True, slots=True)
class Violation:
    """One module-level construct that belongs inside a class."""

    path: pathlib.Path
    line: int
    column: int
    message: str

    @property
    def location(self) -> str:
        """Return the file and line in compiler-style form."""
        return f"{self.path}:{self.line}:{self.column}"

    def __str__(self) -> str:
        """Return a readable lint line."""
        return f"{self.location}: {self.message}"


class ObjectOrientationChecker:
    """Inspect one syntax tree for module-level behavior."""

    def check(
        self,
        path: pathlib.Path,
        tree: ast.Module,
    ) -> tuple[Violation, ...]:
        """Return every violation found in a parsed module."""
        violations: list[Violation] = []
        for statement in tree.body:
            violations.extend(self._statement(path, statement))
        return tuple(violations)

    def _statement(
        self,
        path: pathlib.Path,
        statement: ast.stmt,
    ) -> list[Violation]:
        if isinstance(statement, (ast.ClassDef, ast.Import, ast.ImportFrom)):
            return []
        if isinstance(statement, ast.Expr):
            return self._expression(path, statement)
        if isinstance(statement, (ast.Assign, ast.AnnAssign)):
            return self._assignment(path, statement)
        if isinstance(statement, ast.If):
            return self._branch(path, statement)
        if isinstance(statement, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return [
                self._violation(
                    path,
                    statement,
                    f"module-level function '{statement.name}' belongs in a class",
                ),
            ]
        return [
            self._violation(
                path,
                statement,
                f"module-level {type(statement).__name__} is not allowed",
            ),
        ]

    def _expression(
        self,
        path: pathlib.Path,
        statement: ast.Expr,
    ) -> list[Violation]:
        if isinstance(statement.value, ast.Constant) and isinstance(statement.value.value, str):
            return []
        if self._is_import_setup(statement.value):
            return []
        return [
            self._violation(
                path,
                statement,
                "module-level expression is not allowed; move behavior into a class",
            ),
        ]

    @staticmethod
    def _is_import_setup(value: ast.expr) -> bool:
        """Allow the GI version pins required before importing GTK bindings."""
        return (
            isinstance(value, ast.Call)
            and isinstance(value.func, ast.Attribute)
            and value.func.attr == "require_version"
            and isinstance(value.func.value, ast.Name)
            and value.func.value.id == "gi"
        )

    def _assignment(
        self,
        path: pathlib.Path,
        statement: ast.Assign | ast.AnnAssign,
    ) -> list[Violation]:
        targets = statement.targets if isinstance(statement, ast.Assign) else [statement.target]
        for target in targets:
            if not isinstance(target, ast.Name):
                return [
                    self._violation(
                        path,
                        statement,
                        "module-level assignment must bind a constant name",
                    ),
                ]
            if target.id in SPECIAL_ASSIGNMENTS or CONSTANT_NAME.fullmatch(target.id):
                continue
            return [
                self._violation(
                    path,
                    statement,
                    f"module-level name '{target.id}' is not a constant; move state into a class",
                ),
            ]
        return []

    def _branch(
        self,
        path: pathlib.Path,
        statement: ast.If,
    ) -> list[Violation]:
        if self._is_type_checking(statement.test):
            return self._import_block(path, statement)
        if self._is_main_dispatch(statement.test):
            return self._dispatch_block(path, statement)
        return [
            self._violation(
                path,
                statement,
                "module-level 'if' is only allowed for TYPE_CHECKING imports or main dispatch",
            ),
        ]

    def _import_block(
        self,
        path: pathlib.Path,
        statement: ast.If,
    ) -> list[Violation]:
        for child in statement.body:
            if isinstance(child, (ast.Import, ast.ImportFrom)):
                continue
            return [
                self._violation(
                    path,
                    child,
                    "TYPE_CHECKING block may contain only imports",
                ),
            ]
        return []

    def _dispatch_block(
        self,
        path: pathlib.Path,
        statement: ast.If,
    ) -> list[Violation]:
        for child in statement.body:
            if isinstance(child, ast.Raise):
                continue
            if (
                isinstance(child, ast.Expr)
                and isinstance(child.value, ast.Call)
                and isinstance(child.value.func, ast.Attribute)
            ):
                continue
            return [
                self._violation(
                    path,
                    child,
                    "main dispatch may only raise SystemExit or call a class entry point",
                ),
            ]
        return []

    @staticmethod
    def _is_type_checking(test: ast.expr) -> bool:
        return isinstance(test, ast.Name) and test.id == "TYPE_CHECKING"

    @staticmethod
    def _is_main_dispatch(test: ast.expr) -> bool:
        if not isinstance(test, ast.Compare):
            return False
        if not isinstance(test.left, ast.Name) or test.left.id != "__name__":
            return False
        return any(
            isinstance(operator, ast.Eq) and isinstance(comparator, ast.Constant) and comparator.value == "__main__"
            for operator, comparator in zip(test.ops, test.comparators, strict=True)
        )

    @staticmethod
    def _violation(
        path: pathlib.Path,
        node: ast.stmt,
        message: str,
    ) -> Violation:
        return Violation(
            path=path,
            line=node.lineno,
            column=node.col_offset + 1,
            message=message,
        )


class ModuleNameChecker:
    """Reject underscores in module names except dunder and test modules."""

    def check(self, paths: tuple[pathlib.Path, ...]) -> tuple[Violation, ...]:
        """Return violations for every module and package name below the paths."""
        violations: list[Violation] = []
        for path in paths:
            violations.extend(self._path(path))
        return tuple(violations)

    def _path(self, path: pathlib.Path) -> list[Violation]:
        if path.is_file() and path.suffix == ".py":
            return self._file(path)
        if not path.is_dir():
            return []
        violations: list[Violation] = []
        for directory in path.rglob("*"):
            if not directory.is_dir():
                continue
            violations.extend(self._directory(directory))
        for file in sorted(path.rglob("*.py")):
            violations.extend(self._file(file))
        return violations

    def _file(self, path: pathlib.Path) -> list[Violation]:
        if self._allowed(path.stem, is_file=True):
            return []
        return [self._violation(path, f"module name '{path.name}' must not contain underscores")]

    def _directory(self, path: pathlib.Path) -> list[Violation]:
        if self._allowed(path.name, is_file=False):
            return []
        return [self._violation(path, f"package name '{path.name}' must not contain underscores")]

    @staticmethod
    def _allowed(name: str, *, is_file: bool) -> bool:
        if name.startswith("__") and name.endswith("__"):
            return True
        if is_file and name.startswith("test_"):
            return True
        return "_" not in name

    @staticmethod
    def _violation(path: pathlib.Path, message: str) -> Violation:
        return Violation(path=path, line=1, column=1, message=message)


class ObjectOrientationLint:
    """Run the convention checker over a set of source paths."""

    def __init__(self, paths: tuple[pathlib.Path, ...] = ()) -> None:
        """Store the paths to inspect."""
        self._paths = paths or tuple(pathlib.Path(path) for path in DEFAULT_PATHS)

    @classmethod
    def from_arguments(cls, arguments: list[str] | None = None) -> ObjectOrientationLint:
        """Build the linter from command-line arguments."""
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument(
            "paths",
            nargs="*",
            type=pathlib.Path,
            help="files or directories to inspect; defaults to src and tools",
        )
        parsed = parser.parse_args(arguments)
        return cls(tuple(parsed.paths))

    def run(self) -> int:
        """Print violations and return the process status."""
        files = self._files()
        violations = self.check()
        for violation in violations:
            print(violation)
        if violations:
            print(f"Object-orientation check failed: {len(violations)} violation(s)")
            return 1
        print(f"Object-orientation check passed: {len(files)} file(s)")
        return 0

    def check(self) -> tuple[Violation, ...]:
        """Return every violation in the configured paths."""
        names = ModuleNameChecker().check(self._paths)
        return (*names, *self._violations(self._files()))

    def _files(self) -> tuple[pathlib.Path, ...]:
        found: list[pathlib.Path] = []
        for path in self._paths:
            if path.is_file() and path.suffix == ".py":
                found.append(path)
            elif path.is_dir():
                found.extend(sorted(path.rglob("*.py")))
        return tuple(found)

    @staticmethod
    def _violations(files: tuple[pathlib.Path, ...]) -> tuple[Violation, ...]:
        checker = ObjectOrientationChecker()
        violations: list[Violation] = []
        for path in files:
            try:
                tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            except SyntaxError as error:
                violations.append(
                    Violation(
                        path=path,
                        line=error.lineno or 1,
                        column=error.offset or 1,
                        message=f"could not parse file: {error.msg}",
                    ),
                )
                continue
            violations.extend(checker.check(path, tree))
        return tuple(violations)


if __name__ == "__main__":
    raise SystemExit(ObjectOrientationLint.from_arguments().run())
