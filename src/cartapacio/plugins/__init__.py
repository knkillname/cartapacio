# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""GTK-free plugin contract and built-in host for Cartapacio."""

from cartapacio.plugins.api import (
    DEFAULT_WIDGET_HEIGHT,
    MAX_WIDGET_HEIGHT,
    MIN_WIDGET_HEIGHT,
    PLUGIN_API_VERSION,
    DiagnosticLevel,
    DocumentDecorator,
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
    WidgetDefinition,
    WidgetFenceRenderer,
)
from cartapacio.plugins.host import PluginDiagnostic, PluginHost

__all__ = [
    "DEFAULT_WIDGET_HEIGHT",
    "MAX_WIDGET_HEIGHT",
    "MIN_WIDGET_HEIGHT",
    "PLUGIN_API_VERSION",
    "DiagnosticLevel",
    "DocumentDecorator",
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
    "WidgetDefinition",
    "WidgetFenceRenderer",
]
