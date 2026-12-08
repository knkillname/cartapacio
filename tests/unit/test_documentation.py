# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Contract tests for the changelog and documentation site."""

from __future__ import annotations

import pathlib
import re
import tomllib
import unicodedata

from cartapacio import __about__

ROOT = pathlib.Path(__file__).resolve().parents[2]
CHANGELOG = ROOT / "CHANGELOG.md"
DOCS = ROOT / "docs"
README = ROOT / "README.md"
PYPROJECT = ROOT / "pyproject.toml"
CONFIG = ROOT / "openspec" / "config.yaml"


class DocumentationSource:
    """Read Markdown and return headings outside fenced code blocks."""

    FORBIDDEN_JARGON = (
        "CI",
        "coverage",
        "pyrefly",
        "pytest",
        "refactor",
        "ruff",
        "unit test",
    )
    VERSION_LINE = re.compile(
        r"^##\s+\S+\s+\[(?P<version>\d+\.\d+\.\d+)\]\s+-\s+"
        r"(?P<date>\d{4}-\d{2}-\d{2})$",
        re.MULTILINE,
    )
    UNRELEASED_LINE = re.compile(r"^##\s+\S+\s+\[Unreleased\]$", re.MULTILINE)

    @staticmethod
    def headings(text: str) -> list[tuple[int, str]]:
        """Return heading levels and titles, skipping fenced code blocks."""
        result: list[tuple[int, str]] = []
        fence: str | None = None
        for line in text.splitlines():
            stripped = line.lstrip()
            if stripped.startswith(("```", "~~~")):
                marker = stripped[:3]
                fence = None if fence == marker else marker
                continue
            if fence is not None:
                continue
            match = re.match(r"^(#{1,6})\s+(.+?)\s*$", line)
            if match is not None:
                result.append((len(match.group(1)), match.group(2)))
        return result

    @staticmethod
    def begins_with_emoji(text: str) -> bool:
        """Return whether the first character is an emoji symbol."""
        return bool(text) and unicodedata.category(text[0]) == "So"

    @classmethod
    def assert_emoji_headings(cls, path: pathlib.Path) -> None:
        """Assert that every heading in a document starts with an emoji."""
        for _level, title in cls.headings(path.read_text(encoding="utf-8")):
            assert cls.begins_with_emoji(title), title

    @staticmethod
    def site_text(paths: list[pathlib.Path]) -> str:
        """Join Markdown files into one searchable string."""
        return "\n".join(path.read_text(encoding="utf-8") for path in paths)

    @classmethod
    def assert_scannable(cls, text: str) -> None:
        """Assert that Markdown uses the required scan aids."""
        assert "```{mermaid}" in text
        assert "| --- |" in text
        assert "\n- " in text
        assert ":::{warning}" in text or "⚠️ Warning" in text
        for label in ("⚡ TL;DR", "💡 Tip", "🔍 In detail", "📌 Remember"):
            assert label in text, label


class TestChangelog(DocumentationSource):
    """The changelog follows Keep a Changelog and speaks to end users."""

    def test_changelog_exists(self) -> None:
        """The changelog is checked in at the repository root."""
        assert CHANGELOG.is_file()

    def test_changelog_uses_standard_sections(self) -> None:
        """The changelog names both standards and has an Unreleased section."""
        text = CHANGELOG.read_text(encoding="utf-8")
        assert "Keep a Changelog" in text
        assert "Semantic Versioning" in text
        assert self.UNRELEASED_LINE.search(text) is not None

    def test_newest_release_matches_application_version(self) -> None:
        """The newest dated changelog entry matches the package version."""
        text = CHANGELOG.read_text(encoding="utf-8")
        releases = self.VERSION_LINE.findall(text)
        assert releases
        assert releases[0][0] == __about__.__version__

    def test_changelog_headings_have_emoji(self) -> None:
        """Every changelog heading starts with an emoji."""
        self.assert_emoji_headings(CHANGELOG)

    def test_changelog_uses_end_user_language(self) -> None:
        """The changelog avoids internal tooling and implementation jargon."""
        text = CHANGELOG.read_text(encoding="utf-8")
        for term in self.FORBIDDEN_JARGON:
            pattern = rf"\b{re.escape(term)}\b"
            assert re.search(pattern, text, re.IGNORECASE) is None, term


class TestUserGuide(DocumentationSource):
    """The user guide covers installation, usage, and preview security."""

    USER = DOCS / "user"
    REQUIRED = ("index.md", "installation.md", "usage.md", "preview-security.md")

    def test_user_guide_pages_exist(self) -> None:
        """Every required user-guide page is checked in."""
        for name in self.REQUIRED:
            assert (self.USER / name).is_file(), name

    def test_user_guide_index_reaches_pages(self) -> None:
        """The user-guide toctree reaches each page."""
        text = (self.USER / "index.md").read_text(encoding="utf-8")
        for name in self.REQUIRED:
            if name == "index.md":
                continue
            assert name.removesuffix(".md") in text, name

    def test_user_guide_headings_have_emoji(self) -> None:
        """Every user-guide heading starts with an emoji."""
        for path in self.USER.glob("*.md"):
            self.assert_emoji_headings(path)

    def test_user_guide_has_scannable_elements(self) -> None:
        """The user guide uses diagrams, tables, lists, and admonitions."""
        self.assert_scannable(self.site_text(list(self.USER.glob("*.md"))))


class TestDeveloperGuide(DocumentationSource):
    """The developer guide covers development, verification, and release."""

    DEVELOPER = DOCS / "developer"
    REQUIRED = (
        "index.md",
        "development.md",
        "verification.md",
        "packaging.md",
        "maintaining.md",
        "changelog.md",
        "release-notes-0.1.0.md",
        "release-checklist.md",
    )

    def test_developer_guide_pages_exist(self) -> None:
        """Every required developer-guide page is checked in."""
        for name in self.REQUIRED:
            assert (self.DEVELOPER / name).is_file(), name

    def test_developer_guide_index_reaches_pages(self) -> None:
        """The developer-guide toctree reaches each page."""
        text = (self.DEVELOPER / "index.md").read_text(encoding="utf-8")
        for name in self.REQUIRED:
            if name == "index.md":
                continue
            assert name.removesuffix(".md") in text, name

    def test_developer_guide_headings_have_emoji(self) -> None:
        """Every developer-guide heading starts with an emoji."""
        for path in self.DEVELOPER.glob("*.md"):
            self.assert_emoji_headings(path)

    def test_developer_guide_has_scannable_elements(self) -> None:
        """The developer guide uses diagrams, tables, lists, and admonitions."""
        self.assert_scannable(self.site_text(list(self.DEVELOPER.glob("*.md"))))


class TestDocumentationSite(DocumentationSource):
    """The Sphinx site is configured and complete."""

    PAGES = (
        "index.md",
        "user/index.md",
        "user/installation.md",
        "user/usage.md",
        "user/preview-security.md",
        "developer/index.md",
        "developer/development.md",
        "developer/verification.md",
        "developer/packaging.md",
        "developer/maintaining.md",
        "developer/changelog.md",
        "developer/release-notes-0.1.0.md",
        "developer/release-checklist.md",
    )

    def test_required_pages_exist(self) -> None:
        """Every guide page is present."""
        for name in self.PAGES:
            assert (DOCS / name).is_file(), name

    def test_all_documentation_headings_have_emoji(self) -> None:
        """Every heading in the site starts with an emoji."""
        paths = [path for path in DOCS.rglob("*.md") if "_build" not in path.parts]
        for path in paths:
            self.assert_emoji_headings(path)

    def test_index_links_both_guides_and_changelog(self) -> None:
        """The landing page reaches the user guide, developer guide, and changelog."""
        text = (DOCS / "index.md").read_text(encoding="utf-8")
        assert "user/index.md" in text
        assert "developer/index.md" in text
        assert "developer/changelog.md" in text
        assert ":hidden:" not in text

    def test_index_shows_application_screenshots(self) -> None:
        """The landing page shows the checked-in application screenshots."""
        text = (DOCS / "index.md").read_text(encoding="utf-8")
        assert "cartapacio-main.png" in text
        assert "cartapacio-editor.png" in text

    def test_site_has_required_visual_elements(self) -> None:
        """The site contains Mermaid, tables, lists, and every admonition."""
        paths = [path for path in DOCS.rglob("*.md") if "_build" not in path.parts]
        self.assert_scannable(self.site_text(paths))

    def test_sphinx_configuration_uses_myst_and_mermaid(self) -> None:
        """The Sphinx configuration enables Markdown and Mermaid."""
        text = (DOCS / "conf.py").read_text(encoding="utf-8")
        assert '"myst_parser"' in text
        assert '"sphinxcontrib.mermaid"' in text
        assert 'source_suffix = {".md": "markdown"}' in text
        assert '"colon_fence"' in text
        assert '"deflist"' in text
        assert '"tasklist"' in text
        assert "myst_heading_anchors = 3" in text
        assert 'html_theme = "furo"' in text
        assert "html_logo" in text

    def test_pyproject_configures_docs_environment(self) -> None:
        """Hatch exposes the docs environment, task, and CI build."""
        project = tomllib.loads(PYPROJECT.read_text(encoding="utf-8"))
        environments = project["tool"]["hatch"]["envs"]
        dependencies = environments["docs"]["dependencies"]
        assert any(dependency.startswith("sphinx>=") for dependency in dependencies)
        assert any(dependency.startswith("myst-parser") for dependency in dependencies)
        assert any(dependency.startswith("sphinxcontrib-mermaid") for dependency in dependencies)
        assert any(dependency.startswith("furo") for dependency in dependencies)
        build = environments["docs"]["scripts"]["build"]
        assert "sphinx-build -W" in build
        assert "docs/_build/html" in build
        serve = environments["docs"]["scripts"]["serve"]
        assert "http.server" in serve
        assert "docs/_build/html" in serve
        scripts = environments["default"]["scripts"]
        assert scripts["docs"] == "hatch run docs:build"
        assert "docs:build" in scripts["ci"]

    def test_readme_links_documentation(self) -> None:
        """The README points to the site, both guides, and the changelog."""
        text = README.read_text(encoding="utf-8")
        for path in (
            "docs/index.md",
            "docs/user/index.md",
            "docs/developer/index.md",
            "CHANGELOG.md",
        ):
            assert path in text, path


class TestMaintenanceWorkflow(DocumentationSource):
    """The apply/archive rhythm is documented and configured."""

    def test_maintenance_page_documents_both_triggers(self) -> None:
        """The maintenance page names both OpenSpec triggers and the changelog."""
        text = (DOCS / "developer" / "maintaining.md").read_text(encoding="utf-8")
        assert "openspec-apply" in text
        assert "openspec-archive" in text
        assert "Unreleased" in text
        assert "end users" in text

    def test_maintenance_page_has_workflow_diagram(self) -> None:
        """The maintenance page shows the apply/archive flow with Mermaid."""
        text = (DOCS / "developer" / "maintaining.md").read_text(encoding="utf-8")
        assert "```{mermaid}" in text
        assert "openspec-apply" in text
        assert "openspec-archive" in text

    def test_openspec_config_carries_both_rules(self) -> None:
        """OpenSpec apply and archive guidance carry the maintenance rules."""
        text = CONFIG.read_text(encoding="utf-8")
        assert "update the Sphinx documentation under `docs/`" in text
        assert "run `hatch run docs`" in text
        assert "add its user-visible changes to `CHANGELOG.md` under `Unreleased`" in text
        assert "non-technical end users" in text
