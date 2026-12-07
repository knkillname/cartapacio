# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Vault creation, rename, move, and deletion operations."""

from cartapacio.application.vault.backup import DeletionBackup
from cartapacio.application.vault.common import CollisionError, OperationSummary
from cartapacio.application.vault.creation import CreatePage
from cartapacio.application.vault.deletion import (
    DeletePage,
    DeleteSection,
    DeletionSummary,
)
from cartapacio.application.vault.pages import MovePage, RenamePage
from cartapacio.application.vault.sections import MoveSection, RenameSection

__all__ = [
    "CollisionError",
    "CreatePage",
    "DeletePage",
    "DeleteSection",
    "DeletionBackup",
    "DeletionSummary",
    "MovePage",
    "MoveSection",
    "OperationSummary",
    "RenamePage",
    "RenameSection",
]
