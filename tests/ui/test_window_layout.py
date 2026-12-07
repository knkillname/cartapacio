# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the adaptive two-pane window layout."""

import pathlib
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.settings import CartapacioSettings
from cartapacio.window import CartapacioWindow, SidebarNode
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults, VaultBuilder

pytestmark = pytest.mark.ui


class LayoutHarness:
    """Start isolated applications with or without a vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(
        self,
        vault: pathlib.Path | None = None,
        settings: CartapacioSettings | None = None,
    ) -> CartapacioApplication:
        """Register and activate an application."""
        application = CartapacioApplication(
            CommandOptions(vault=vault),
            application_id=f"io.github.knkillname.CartapacioLayout{uuid.uuid4().hex}",
            settings=settings or self.factory.create(),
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


class TestWindowLayout:
    """The shell exposes the two-pane and placeholder contract."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = LayoutHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_no_vault_shows_welcome(self) -> None:
        """A fresh launch shows the welcome page and Open Folder action."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert isinstance(window.split_view, Adw.NavigationSplitView)
            assert window.content_stack.get_visible_child_name() == "welcome"
            assert window.status_page.get_title() == "Cartapacio"
            assert window.status_page.get_description() == "Open a Wiki Folder to begin"
            assert window.lookup_action("open-folder") is not None
            child = window.status_page.get_child()
            assert isinstance(child, Gtk.Button)
            assert child.get_label() == "Open Folder"
        finally:
            self._harness.stop(application)

    def test_fixture_vault_shows_no_selection(self) -> None:
        """A real vault loads and shows the no-selection placeholder."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            assert window.vault == FixtureVaults.path("basic").resolve()
            assert window.content_stack.get_visible_child_name() == "no-selection"
            assert window.no_selection_page.get_title() == "No Page Selected"
        finally:
            self._harness.stop(application)

    def test_placeholders_can_be_selected(self) -> None:
        """Section and page placeholders are exposed for later changes."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            window.show_section_placeholder()
            assert window.content_stack.get_visible_child_name() == "section"
            window.show_page_placeholder()
            assert window.content_stack.get_visible_child_name() == "page"
        finally:
            self._harness.stop(application)

    def test_sidebar_toggle_action(self) -> None:
        """The sidebar toggle changes the visible pane."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            assert window.lookup_action("toggle-sidebar") is not None
            window.split_view.set_show_content(False)
            assert window.activate_action("win.toggle-sidebar", None)
            assert window.split_view.get_show_content()
        finally:
            self._harness.stop(application)

    def test_sidebar_tree_matches_the_fixture(self) -> None:
        """Sections and pages populate the tree in order."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            model = window.sidebar_model
            assert model is not None
            assert model.get_n_items() == 6
            projects = model.get_row(0)
            assert projects is not None
            project_node = projects.get_item()
            assert isinstance(project_node, SidebarNode)
            assert project_node.name == "Projects"
            projects.set_expanded(True)
            assert [child.name for child in projects.get_children() or ()] == ["Design", "Roadmap", "roadmap"]
        finally:
            self._harness.stop(application)

    def test_selecting_a_page_and_a_section(self) -> None:
        """Selection switches the content placeholder."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            model = window.sidebar_model
            assert model is not None
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            selection.set_selected(1)
            assert window.content_stack.get_visible_child_name() == "page"
            selection.set_selected(0)
            assert window.content_stack.get_visible_child_name() == "section"
        finally:
            self._harness.stop(application)

    def test_expansion_state_is_persisted(self) -> None:
        """Expanded sections survive a relaunch."""
        settings = self._harness.factory.create()
        application = self._harness.start(FixtureVaults.path("basic"), settings)
        try:
            window = self._harness.window(application)
            model = window.sidebar_model
            assert model is not None
            row = model.get_row(0)
            assert row is not None
            row.set_expanded(True)
            assert settings.expanded_sections == ["Projects"]
        finally:
            self._harness.stop(application)

        application = self._harness.start(FixtureVaults.path("basic"), settings)
        try:
            window = self._harness.window(application)
            model = window.sidebar_model
            assert model is not None
            row = model.get_row(0)
            assert row is not None
            assert row.get_expanded()
        finally:
            self._harness.stop(application)

    def test_section_overview_lists_children(self) -> None:
        """Selecting a section lists its child sections and pages."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            selection.set_selected(1)
            selection.set_selected(0)
            assert window.section_page.get_visible_child_name() == "list"
            rows: list[str] = []
            index = 0
            while (row := window.section_list.get_row_at_index(index)) is not None:
                assert isinstance(row, Adw.ActionRow)
                rows.append(row.get_title())
                index += 1
            assert rows == ["Design", "Roadmap", "roadmap"]
            assert window.new_page_button.get_visible()
            assert window.content_title.get_subtitle() == "Projects"
        finally:
            self._harness.stop(application)

    def test_section_row_opens_a_page(self) -> None:
        """Activating a page row shows the page placeholder."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            selection.set_selected(1)
            selection.set_selected(0)
            row = window.section_list.get_row_at_index(1)
            assert isinstance(row, Adw.ActionRow)
            window.section_list.emit("row-activated", row)
            assert window.content_stack.get_visible_child_name() == "page"
            assert window.content_title.get_title() == "Roadmap"
        finally:
            self._harness.stop(application)

    def test_section_breadcrumb(self) -> None:
        """A nested section shows its path in the subtitle."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            window = self._harness.window(application)
            model = window.sidebar_model
            assert model is not None
            projects = model.get_row(0)
            assert projects is not None
            projects.set_expanded(True)
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            design_position = None
            for index in range(model.get_n_items()):
                candidate = model.get_row(index)
                if candidate is None:
                    continue
                node = candidate.get_item()
                if isinstance(node, SidebarNode) and node.name == "Design":
                    design_position = candidate.get_position()
                    break
            assert design_position is not None
            selection.set_selected(design_position)
            assert window.content_title.get_title() == "Design"
            assert window.content_title.get_subtitle() == "Projects / Design"
        finally:
            self._harness.stop(application)

    def test_empty_section_overview(self, vault: VaultBuilder) -> None:
        """An empty section shows the Empty Section placeholder."""
        vault.add_section("Empty")
        vault.add_page("Home")
        application = self._harness.start(vault.root)
        try:
            window = self._harness.window(application)
            selection = window.sidebar_list.get_model()
            assert isinstance(selection, Gtk.SingleSelection)
            selection.set_selected(1)
            selection.set_selected(0)
            assert window.section_page.get_visible_child_name() == "empty"
            assert window.new_page_button.get_visible()
            assert window.lookup_action("new-page") is not None
        finally:
            self._harness.stop(application)

    def test_f9_toggles_sidebar(self) -> None:
        """F9 is bound to the sidebar toggle."""
        application = self._harness.start(FixtureVaults.path("basic"))
        try:
            assert application.get_accels_for_action("win.toggle-sidebar") == ["F9"]
        finally:
            self._harness.stop(application)

    def test_empty_vault_shows_sidebar_placeholder(
        self,
        vault: VaultBuilder,
    ) -> None:
        """A vault with no pages shows the empty sidebar state."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.set_vault(vault.root)
            assert window.sidebar_stack.get_visible_child_name() == "empty"
            empty = window.sidebar_stack.get_visible_child()
            assert isinstance(empty, Adw.StatusPage)
            assert empty.get_title() == "Empty Wiki Folder"
        finally:
            self._harness.stop(application)

    def test_missing_vault_keeps_welcome(self) -> None:
        """An invalid path does not pretend to be a loaded vault."""
        application = self._harness.start(pathlib.Path("/tmp/does-not-exist-cartapacio"))
        try:
            window = self._harness.window(application)
            assert window.vault is None
            assert window.content_stack.get_visible_child_name() == "welcome"
        finally:
            self._harness.stop(application)
