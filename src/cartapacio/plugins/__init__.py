# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""GTK-free plugin contract and built-in host for Cartapacio."""

from cartapacio.plugins.api import (
    PLUGIN_API_VERSION,
    DiagnosticLevel,
    FencedBlock,
    FencedBlockRenderer,
    Heading,
    HeadingDecorator,
    HtmlClassTransformer,
    HtmlFragment,
    IndexProvider,
    LinkDecorator,
    LinkTarget,
    MetadataField,
    PanelContribution,
    PanelProvider,
    Plugin,
    PluginContext,
    PluginManifest,
)
from cartapacio.plugins.host import PluginDiagnostic, PluginHost

__all__ = [
    "PLUGIN_API_VERSION",
    "DiagnosticLevel",
    "FencedBlock",
    "FencedBlockRenderer",
    "Heading",
    "HeadingDecorator",
    "HtmlClassTransformer",
    "HtmlFragment",
    "IndexProvider",
    "LinkDecorator",
    "LinkTarget",
    "MetadataField",
    "PanelContribution",
    "PanelProvider",
    "Plugin",
    "PluginContext",
    "PluginDiagnostic",
    "PluginHost",
    "PluginManifest",
]
