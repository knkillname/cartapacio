//! Tasks Explorer shell plugin implementation.
//!
//! Exposes pending Markdown tasks from every notebook page through the header
//! bar when the plugin is enabled. The UI integration lives in the front end
//! and queries activation through [`crate::plugins::ShellPluginSet`].

use crate::i18n::t;
use crate::plugins::{ShellPlugin, ShellPluginDescriptor};

/// Stable identifier of the pending-tasks explorer shell plugin.
pub const TASKS_EXPLORER_ID: &str = "tasks-explorer";

/// Pending-tasks explorer plugin descriptor implementation.
pub struct TasksExplorerPlugin;

impl ShellPlugin for TasksExplorerPlugin {
    fn descriptor(&self) -> ShellPluginDescriptor {
        ShellPluginDescriptor::new(
            TASKS_EXPLORER_ID,
            t("Tasks Explorer"),
            t("Show pending Markdown tasks from every page in the header bar"),
            true,
        )
    }
}
