# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Create pages inside a Wiki Folder."""

from __future__ import annotations

import datetime

from cartapacio.application.vault.common import CollisionError
from cartapacio.domain.links.resolver import VaultIndex
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.repository import PageRepository  # noqa: TC001
from cartapacio.domain.pages.slug import PageName, Slug


class CreatePage:
    """Create a page with a valid header and display name."""

    def __init__(self, repository: PageRepository) -> None:
        """Store the repository."""
        self._repository = repository

    def execute(
        self,
        parent: Slug | None,
        name: PageName,
        *,
        created: datetime.datetime | None = None,
    ) -> Page:
        """Create a page under a parent section or at the root."""
        tree = self._repository.scan()
        index = VaultIndex(tree)
        slug = parent.child(name) if parent is not None else Slug(name.text)
        if parent is not None and not (
            index.has_directory(parent.text) or index.page_for_slug(parent.text) is not None
        ):
            msg = f"destination parent {parent} does not exist"
            raise FileNotFoundError(msg)
        existing = {entry.page.slug.collision_key for entry in tree.iter_pages()}
        if slug.collision_key in existing or index.has_directory(slug.text):
            msg = f"page {slug} already exists"
            raise CollisionError(msg)
        page = Page.create(
            slug,
            created or datetime.datetime.now(datetime.UTC),
        )
        self._repository.create_page(page)
        return page
