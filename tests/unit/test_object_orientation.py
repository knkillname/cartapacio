# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Contract tests for the object-oriented source linter."""

import pathlib

import pytest

from tools.oolint import ModuleNameChecker, ObjectOrientationLint

pytestmark = pytest.mark.unit


class TestObjectOrientationLint:
    """Application and tooling source keep behavior inside classes."""

    def test_source_trees_pass(self) -> None:
        """No module-level function or mutable state exists in source."""
        linter = ObjectOrientationLint(
            (pathlib.Path("src"), pathlib.Path("tools")),
        )
        assert linter.check() == ()

    def test_test_tree_module_names_pass(self) -> None:
        """Test modules use only dunder or test_ underscore names."""
        assert ModuleNameChecker().check((pathlib.Path("tests"),)) == ()

    def test_module_level_function_is_reported(self, tmp_path: pathlib.Path) -> None:
        """A plain module-level function fails the convention."""
        source = tmp_path / "sample.py"
        source.write_text("def behavior() -> None:\n    pass\n", encoding="utf-8")
        violations = ObjectOrientationLint((tmp_path,)).check()
        assert len(violations) == 1
        assert "module-level function 'behavior'" in violations[0].message

    def test_underscore_module_name_is_reported(self, tmp_path: pathlib.Path) -> None:
        """A regular module name must not contain underscores."""
        source = tmp_path / "bad_name.py"
        source.write_text('"""Module."""\n', encoding="utf-8")
        violations = ObjectOrientationLint((tmp_path,)).check()
        assert any("must not contain underscores" in violation.message for violation in violations)

    def test_underscore_package_name_is_reported(self, tmp_path: pathlib.Path) -> None:
        """A package directory must not contain underscores."""
        package = tmp_path / "bad_package"
        package.mkdir()
        (package / "module.py").write_text('"""Module."""\n', encoding="utf-8")
        violations = ObjectOrientationLint((tmp_path,)).check()
        assert any("bad_package" in violation.message for violation in violations)

    def test_dunder_and_test_names_are_allowed(self, tmp_path: pathlib.Path) -> None:
        """Dunder modules and test modules may keep their underscores."""
        (tmp_path / "__init__.py").write_text('"""Package."""\n', encoding="utf-8")
        (tmp_path / "test_behavior.py").write_text('"""Test module."""\n', encoding="utf-8")
        assert ObjectOrientationLint((tmp_path,)).check() == ()

    def test_mutable_module_state_is_reported(self, tmp_path: pathlib.Path) -> None:
        """A lowercase module-level assignment fails the convention."""
        source = tmp_path / "sample.py"
        source.write_text("state = {}\n", encoding="utf-8")
        violations = ObjectOrientationLint((tmp_path,)).check()
        assert len(violations) == 1
        assert "not a constant" in violations[0].message

    def test_constants_and_classes_are_allowed(self, tmp_path: pathlib.Path) -> None:
        """Constants and class definitions satisfy the convention."""
        source = tmp_path / "sample.py"
        source.write_text(
            '"""Module."""\n\nLIMIT = 3\n\n\nclass Service:\n    """Behavior."""\n',
            encoding="utf-8",
        )
        assert ObjectOrientationLint((tmp_path,)).check() == ()
