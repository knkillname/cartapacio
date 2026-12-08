# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the checked-in fixture Wiki Folders."""

import os
import pathlib
import unicodedata

from cartapacio.domain.links.resolver import LinkResolver, LinkTargetKind, VaultIndex
from cartapacio.domain.pages.header import HeaderProblem
from cartapacio.domain.pages.predicate import PagePredicate, PageStatus
from cartapacio.infrastructure.filesystem.repository import FileSystemPageRepository
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from tests.support.vault import FixtureVaults, VaultBuilder


class TestBasicFixture:
    """The basic fixture covers the vault tree and invalid-file cases."""

    EXPECTED_FILES = frozenset(
        {
            "Home.md",
            "2026_notes.md",
            "diseño.md",
            "w.md",
            "w/Child.md",
            "w/diagram.png",
            "Projects/Roadmap.md",
            "Projects/roadmap.md",
            "Projects/Design/Notes.md",
            "My Page.md",
            "missing-header.md",
            "missingheader.md",
            "malformed.md",
            "newer.md",
        },
    )

    def test_file_inventory(self) -> None:
        """The fixture contains exactly the documented files."""
        root = FixtureVaults.path("basic")
        paths = {path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file()}
        assert paths == self.EXPECTED_FILES

    def test_sections_and_page_namespace(self) -> None:
        """Projects and Design are sections; w is a page namespace."""
        root = FixtureVaults.path("basic")
        assert (root / "Projects").is_dir()
        assert not (root / "Projects.md").exists()
        assert (root / "Projects" / "Design").is_dir()
        assert not (root / "Projects" / "Design.md").exists()
        assert (root / "w.md").is_file()
        assert (root / "w").is_dir()
        assert (root / "w" / "Child.md").is_file()
        assert (root / "w" / "diagram.png").is_file()

    def test_unicode_leading_digit_and_case_variant(self) -> None:
        """The fixture includes NFC, leading-digit, and case variants."""
        root = FixtureVaults.path("basic")
        assert unicodedata.is_normalized("NFC", "diseño.md")
        assert (root / "diseño.md").is_file()
        assert (root / "2026_notes.md").is_file()
        assert (root / "Projects" / "Roadmap.md").is_file()
        assert (root / "Projects" / "roadmap.md").is_file()

    def test_invalid_cases_are_present(self) -> None:
        """Each invalid fixture carries its intended defect."""
        root = FixtureVaults.path("basic")
        assert (root / "My Page.md").is_file()
        for name in ("missing-header.md", "missingheader.md"):
            assert (
                not (root / name)
                .read_text(encoding="utf-8")
                .startswith(
                    "---",
                )
            )
        assert "schema-version: [1" in (root / "malformed.md").read_text(
            encoding="utf-8",
        )
        assert "schema-version: 2" in (root / "newer.md").read_text(
            encoding="utf-8",
        )

    def test_missing_header_fixture_classifies_as_missing_header(self) -> None:
        """A valid slug without front matter reports missing-header end to end."""
        root = FixtureVaults.path("basic")
        document = (root / "missingheader.md").read_text(encoding="utf-8")
        verdict = PagePredicate.evaluate("missingheader.md", document)
        assert verdict.status is PageStatus.IGNORED
        assert verdict.problem is HeaderProblem.MISSING_HEADER


class TestFixtureVaultCopy:
    """The fixture-copy fixture and the builder stay isolated."""

    def test_fixture_vault_copies_basic(
        self,
        fixture_vault: pathlib.Path,
        vault: VaultBuilder,
    ) -> None:
        """A copied fixture and a temporary builder do not share a root."""
        assert (fixture_vault / "Home.md").is_file()
        assert vault.root.is_dir()
        assert fixture_vault != vault.root


class TestLinksFixture:
    """The links fixture covers every Markdown link form."""

    EXPECTED_FILES = frozenset(
        {
            "Source.md",
            "Target.md",
            "Nested/Child.md",
            "assets/pic.png",
        },
    )

    def test_file_inventory(self) -> None:
        """The links fixture contains exactly the documented files."""
        root = FixtureVaults.path("links")
        paths = {path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file()}
        assert paths == self.EXPECTED_FILES

    def test_source_link_forms(self) -> None:
        """The source page exercises every supported link form."""
        source = (FixtureVaults.path("links") / "Source.md").read_text(
            encoding="utf-8",
        )
        expected = (
            "[Target](Target.md)",
            "[Fragment](Target.md#section)",
            '[Titled](Target.md "Target title")',
            "[External](https://example.com)",
            "![Picture](assets/pic.png)",
            "[Reference][target]",
            '[target]: Target.md "Target title"',
            "[Collapsed][]",
            "[collapsed]: Nested/Child.md",
            '<a href="Target.md">Raw link</a>',
            '<img src="assets/pic.png" alt="Raw image">',
            "[Missing](Missing.md)",
            "`[Hidden](Hidden.md)`",
            "[Fenced](Hidden.md)",
        )
        for fragment in expected:
            assert fragment in source

    def test_nested_relative_and_root_links(self) -> None:
        """A nested page links to the same target relatively and from root."""
        child = (FixtureVaults.path("links") / "Nested" / "Child.md").read_text(
            encoding="utf-8",
        )
        assert "[Target](../Target.md)" in child
        assert "[Target](/Target.md)" in child


class TestFixtureContract:
    """Valid static pages share the Change 07 header contract."""

    HEADER = (
        "---\n"
        f"content-type: {VaultBuilder.CONTENT_TYPE}\n"
        f"schema-version: {VaultBuilder.SCHEMA_VERSION}\n"
        f'created: "{VaultBuilder.CREATED}"\n'
        "---\n"
    )
    VALID_BASIC = frozenset(
        {
            "Home.md",
            "2026_notes.md",
            "diseño.md",
            "w.md",
            "w/Child.md",
            "Projects/Roadmap.md",
            "Projects/roadmap.md",
            "Projects/Design/Notes.md",
        },
    )
    VALID_LINKS = frozenset(
        {
            "Source.md",
            "Target.md",
            "Nested/Child.md",
        },
    )

    def test_valid_pages_share_the_header_contract(self) -> None:
        """Every valid page uses the documented MIME, version, and timestamp."""
        for name in sorted(self.VALID_BASIC):
            text = (FixtureVaults.path("basic") / name).read_text(encoding="utf-8")
            assert text.startswith(self.HEADER), name
        for name in sorted(self.VALID_LINKS):
            text = (FixtureVaults.path("links") / name).read_text(encoding="utf-8")
            assert text.startswith(self.HEADER), name

    def test_invalid_pages_carry_their_intended_defect(self) -> None:
        """Invalid pages fail in one specific, documented way."""
        root = FixtureVaults.path("basic")
        assert " " in (root / "My Page.md").name
        assert (root / "My Page.md").read_text(encoding="utf-8").startswith(self.HEADER)
        for name in ("missing-header.md", "missingheader.md"):
            assert not (root / name).read_text(encoding="utf-8").startswith(self.HEADER)
        malformed = (root / "malformed.md").read_text(encoding="utf-8")
        assert "schema-version: [1" in malformed
        assert not malformed.startswith(self.HEADER)
        newer = (root / "newer.md").read_text(encoding="utf-8")
        assert "schema-version: 2" in newer
        assert not newer.startswith(self.HEADER)

    def test_contract_is_independent_of_filesystem_mtimes(
        self,
        fixture_vault: pathlib.Path,
    ) -> None:
        """Changing mtimes does not change the fixture contract."""
        for path in fixture_vault.rglob("*"):
            if path.is_file():
                os.utime(path, (0, 0))
        for name in sorted(self.VALID_BASIC):
            text = (fixture_vault / name).read_text(encoding="utf-8")
            assert text.startswith(self.HEADER), name


class TestQuixoteFixture:
    """The narrative fixture scans cleanly and every link resolves."""

    EXPECTED_FILES = frozenset(
        {
            "Home.md",
            "Books/AmadisDeGaula.md",
            "Books/LaGalatea.md",
            "Books/ReadingQueue.md",
            "Books/TirantLoBlanc.md",
            "Chronicles/CaveOfMontesinos.md",
            "Chronicles/FirstSally.md",
            "Chronicles/FlocksAndArmies.md",
            "Chronicles/Windmills.md",
            "People/DonQuixote.md",
            "People/DulcineaDelToboso.md",
            "People/Rocinante.md",
            "People/SanchoPanza.md",
            "People/SanchoPanza/DailyLog.md",
            "People/SanchoPanza/LetterToTeresa.md",
            "People/SanchoPanza/proverbs.txt",
            "Places/Barcelona.md",
            "Places/LaMancha.md",
            "Places/SierraMorena.md",
            "Projects/DulcineaDisenchantment.md",
            "Projects/LibraryRescue.md",
            "Projects/SanchoGovernorship.md",
            "Projects/WindmillInspection.md",
        },
    )

    def test_file_inventory(self) -> None:
        """The fixture contains exactly the narrative files."""
        root = FixtureVaults.path("quixote")
        paths = {path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file()}
        assert paths == self.EXPECTED_FILES

    def test_narrative_vault_scans_cleanly(self) -> None:
        """Every page is supported and nothing is ignored or colliding."""
        tree = FileSystemPageRepository(FixtureVaults.path("quixote")).scan()
        assert tree.ignored == ()
        assert tree.collisions == ()
        entries = tuple(tree.iter_pages())
        assert len(entries) == 22
        assert all(entry.page.is_supported for entry in entries)

    def test_sancho_namespace_and_ledger(self) -> None:
        """Sancho's page owns his log, letter, and proverb collection."""
        tree = FileSystemPageRepository(FixtureVaults.path("quixote")).scan()
        sancho = next(entry for entry in tree.iter_pages() if entry.page.slug.text == "People/SanchoPanza")
        assert sancho.has_namespace
        assert [page.name for page in sancho.pages] == ["DailyLog", "LetterToTeresa"]
        assert [asset.name for asset in sancho.assets] == ["proverbs.txt"]

    def test_every_managed_link_resolves(self) -> None:
        """The narrative cross-links never point at a missing page or asset."""
        tree = FileSystemPageRepository(FixtureVaults.path("quixote")).scan()
        resolver = LinkResolver(VaultIndex(tree))
        scanner = SourceSpanLinkScanner()
        broken: list[tuple[str, str]] = []
        for entry in tree.iter_pages():
            for occurrence in scanner.scan(entry.page.to_document()):
                if not occurrence.is_managed:
                    continue
                target = resolver.resolve(entry.page.slug, occurrence.destination)
                if target.kind is LinkTargetKind.BROKEN:
                    broken.append((entry.page.slug.text, occurrence.destination))
        assert broken == []
