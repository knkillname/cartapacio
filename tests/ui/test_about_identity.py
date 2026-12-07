# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests that the About dialog matches the shipped metadata."""

import pathlib
import uuid
import xml.etree.ElementTree as ET

import pytest

from cartapacio import __about__
from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


def metainfo() -> ET.Element:
    """Return the shipped AppStream metadata root."""
    path = pathlib.Path(__file__).resolve().parents[2] / "data" / f"{__about__.APPLICATION_ID}.metainfo.xml"
    return ET.parse(path).getroot()


def metainfo_url(root: ET.Element, kind: str) -> str:
    """Return one URL from the metainfo file."""
    element = root.find(f"url[@type='{kind}']")
    assert element is not None
    assert element.text is not None
    return element.text


class AboutHarness:
    """Start an isolated application over the fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioAbout{uuid.uuid4().hex}",
            settings=self.factory.create(),
        )
        application.register(None)
        application.activate()
        return application

    @staticmethod
    def window(application: CartapacioApplication) -> CartapacioWindow:
        """Return the active window."""
        window = application.get_active_window()
        assert isinstance(window, CartapacioWindow)
        return window

    @staticmethod
    def stop(application: CartapacioApplication) -> None:
        """Destroy the window and quit."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()

    def close(self) -> None:
        """Remove the temporary schema."""
        self.factory.close()


class TestAboutIdentity:
    """The About dialog mirrors AppStream and desktop identity."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = AboutHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_about_dialog_matches_metainfo(self) -> None:
        """Name, summary, version, URLs, and developer come from metadata."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.activate_action("win.about", None)
            dialog = window.about_dialog
            assert isinstance(dialog, Adw.AboutDialog)
            root = metainfo()
            assert dialog.get_application_name() == root.findtext("name")
            assert dialog.get_comments() == root.findtext("summary")
            assert dialog.get_version() == __about__.__version__
            assert dialog.get_application_icon() == __about__.APPLICATION_ID
            assert dialog.get_website() == metainfo_url(root, "homepage")
            assert dialog.get_issue_url() == metainfo_url(root, "bugtracker")
            assert list(dialog.get_developers()) == [root.findtext("developer/name")]
            assert dialog.get_license_type() is Gtk.License.MIT_X11
            dialog.close()
        finally:
            AboutHarness.stop(application)
