# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Domain tests for category grouping."""

import pytest

from cartapacio.domain.pages.categories import CategoryIndex
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.slug import Slug

pytestmark = pytest.mark.domain


class Pages:
    """Build supported pages with optional category lists."""

    @staticmethod
    def page(slug: str, *categories: str) -> Page:
        """Return a page whose front matter carries the categories."""
        lines = [
            "---",
            "content-type: text/vnd.cartapacio.page+markdown",
            "schema-version: 1",
            'created: "2026-01-01T00:00:00Z"',
        ]
        if categories:
            lines.append("categories: [" + ", ".join(categories) + "]")
        lines.extend(["---", "", f"# {slug}", ""])
        return Page.from_document(f"{slug}.md", "\n".join(lines))


class TestGrouping:
    """Category names group case-insensitively."""

    def test_groups_different_casing(self) -> None:
        """Science and science belong to the same group."""
        index = CategoryIndex([Pages.page("Alpha", "Science"), Pages.page("Beta", "science")])
        assert len(index.categories) == 1
        category = index.categories[0]
        assert category.key == "science"
        assert category.pages == (Slug("Alpha"), Slug("Beta"))
        assert category.count == 2

    def test_displays_the_first_spelling_in_slug_order(self) -> None:
        """The alphabetically first page settles the displayed spelling."""
        index = CategoryIndex([Pages.page("Zulu", "science"), Pages.page("Alpha", "Science")])
        assert index.categories[0].name == "Science"

    def test_pages_are_sorted_by_slug(self) -> None:
        """Member pages follow slug order regardless of input order."""
        index = CategoryIndex(
            [
                Pages.page("Zulu", "Notes"),
                Pages.page("Alpha", "Notes"),
                Pages.page("Mike", "Notes"),
            ],
        )
        assert index.categories[0].pages == (Slug("Alpha"), Slug("Mike"), Slug("Zulu"))

    def test_categories_are_sorted_by_display_name(self) -> None:
        """The category list is deterministic and case-insensitive."""
        index = CategoryIndex(
            [
                Pages.page("Alpha", "Writing", "alpha"),
                Pages.page("Beta", "Beta"),
            ],
        )
        assert [category.name for category in index.categories] == [
            "alpha",
            "Beta",
            "Writing",
        ]

    def test_page_without_categories_adds_no_group(self) -> None:
        """A plain page does not create an empty category."""
        index = CategoryIndex([Pages.page("Plain")])
        assert index.categories == ()

    def test_repeated_claims_from_one_page_count_once(self) -> None:
        """A page that repeats a category appears once in the group."""
        index = CategoryIndex([Pages.page("Alpha", "Science", "science")])
        assert index.categories[0].pages == (Slug("Alpha"),)
        assert index.categories[0].count == 1

    def test_for_page_returns_categories_in_order(self) -> None:
        """Page lookup returns each category once in category order."""
        index = CategoryIndex([Pages.page("Alpha", "Writing", "Science")])
        assert [category.name for category in index.for_page(Slug("Alpha"))] == [
            "Science",
            "Writing",
        ]

    def test_for_unknown_page_returns_nothing(self) -> None:
        """A page that is not indexed has no categories."""
        index = CategoryIndex([Pages.page("Alpha", "Science")])
        assert index.for_page(Slug("Missing")) == ()


class TestLookup:
    """Lookups normalize names and tolerate unknown values."""

    def test_get_ignores_case_and_spacing(self) -> None:
        """A lookup accepts a differently cased and spaced name."""
        index = CategoryIndex([Pages.page("Alpha", "How To")])
        category = index.get("  how   to ")
        assert category is not None
        assert category.name == "How To"

    def test_get_unknown_returns_none(self) -> None:
        """An unknown category is absent rather than an error."""
        index = CategoryIndex([Pages.page("Alpha", "Science")])
        assert index.get("History") is None

    def test_empty_index(self) -> None:
        """An index with no pages has no categories."""
        index = CategoryIndex()
        assert index.categories == ()
        assert index.get("Science") is None


class TestUpdates:
    """The index updates in place after page changes."""

    def test_updated_page_changes_groups(self) -> None:
        """Replacing a page moves it to its new category."""
        index = CategoryIndex([Pages.page("Alpha", "Science")])
        index.update_page(Pages.page("Alpha", "History"))
        assert index.get("Science") is None
        category = index.get("History")
        assert category is not None
        assert category.pages == (Slug("Alpha"),)

    def test_updated_page_removes_all_categories(self) -> None:
        """Removing categories leaves no stale group."""
        index = CategoryIndex([Pages.page("Alpha", "Science")])
        index.update_page(Pages.page("Alpha"))
        assert index.categories == ()

    def test_display_spelling_can_change_after_update(self) -> None:
        """A new earlier page settles the display spelling."""
        index = CategoryIndex([Pages.page("Zulu", "science")])
        assert index.categories[0].name == "science"
        index.update_page(Pages.page("Alpha", "Science"))
        assert index.categories[0].name == "Science"

    def test_remove_page_drops_the_last_member(self) -> None:
        """Removing the last member removes the category."""
        index = CategoryIndex([Pages.page("Alpha", "Science")])
        index.remove_page(Slug("Alpha"))
        assert index.categories == ()

    def test_remove_page_keeps_other_members(self) -> None:
        """Removing one member keeps the group for the others."""
        index = CategoryIndex([Pages.page("Alpha", "Science"), Pages.page("Beta", "Science")])
        index.remove_page(Slug("Alpha"))
        category = index.get("Science")
        assert category is not None
        assert category.pages == (Slug("Beta"),)


class TestNormalization:
    """Names normalize consistently."""

    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("Science", "science"),
            ("  Science  ", "science"),
            ("How   To", "how to"),
            ("SCIENCE", "science"),
        ],
    )
    def test_normalize(self, raw: str, expected: str) -> None:
        """Whitespace and case collapse into one key."""
        assert CategoryIndex.normalize(raw) == expected
