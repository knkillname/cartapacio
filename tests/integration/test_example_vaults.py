# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Integration tests for the checked-in user-facing example Wiki Folders."""

from cartapacio.domain.links.resolver import LinkResolver, LinkTargetKind, VaultIndex
from cartapacio.infrastructure.filesystem.repository import FileSystemPageRepository
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from tests.support.vault import ExampleVaults


class TestQuixoteExample:
    """The narrative example scans cleanly and every link resolves."""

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
        """The example contains exactly the narrative files."""
        root = ExampleVaults.path("quixote")
        paths = {path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file()}
        assert paths == self.EXPECTED_FILES

    def test_narrative_example_scans_cleanly(self) -> None:
        """Every page is supported and nothing is ignored or colliding."""
        tree = FileSystemPageRepository(ExampleVaults.path("quixote")).scan()
        assert tree.ignored == ()
        assert tree.collisions == ()
        entries = tuple(tree.iter_pages())
        assert len(entries) == 22
        assert all(entry.page.is_supported for entry in entries)

    def test_sancho_namespace_and_ledger(self) -> None:
        """Sancho's page owns his log, letter, and proverb collection."""
        tree = FileSystemPageRepository(ExampleVaults.path("quixote")).scan()
        sancho = next(entry for entry in tree.iter_pages() if entry.page.slug.text == "People/SanchoPanza")
        assert sancho.has_namespace
        assert [page.name for page in sancho.pages] == ["DailyLog", "LetterToTeresa"]
        assert [asset.name for asset in sancho.assets] == ["proverbs.txt"]

    def test_every_managed_link_resolves(self) -> None:
        """The narrative cross-links never point at a missing page or asset."""
        tree = FileSystemPageRepository(ExampleVaults.path("quixote")).scan()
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
