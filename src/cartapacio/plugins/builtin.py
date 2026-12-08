# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Static registry of plugins shipped with Cartapacio.

Later changes append their plugin objects to the tuple. Nothing is discovered
from the filesystem or from installed packages in the first kernel.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, ClassVar

if TYPE_CHECKING:
    from collections.abc import Iterable

    from cartapacio.plugins.api import Plugin

from cartapacio.plugins.equations import EquationsPlugin
from cartapacio.plugins.host import PluginHost
from cartapacio.plugins.mermaid import MermaidPlugin
from cartapacio.plugins.toc import TocPlugin


class BuiltInPlugins:
    """The plugin set that ships inside the application package."""

    _PLUGINS: ClassVar[tuple[Plugin, ...]] = (
        EquationsPlugin.create(),
        MermaidPlugin.create(),
        TocPlugin.create(),
    )

    @classmethod
    def plugins(cls) -> tuple[Plugin, ...]:
        """Return every built-in plugin in registration order."""
        return cls._PLUGINS

    @classmethod
    def host(cls, disabled: Iterable[str] = ()) -> PluginHost:
        """Build a host over the enabled built-in plugins."""
        excluded = frozenset(disabled)
        return PluginHost(plugin for plugin in cls._PLUGINS if plugin.manifest.plugin_id not in excluded)
