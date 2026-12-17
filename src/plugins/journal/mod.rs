//! Journal shell plugin descriptor and calendar helpers.
//!
//! Exposes journal actions and the sidebar journal calendar view when enabled.
//! Canonical journal note paths and open-or-create behavior remain in
//! [`crate::notebook::journal`]; this module owns the plugin descriptor and
//! UI-independent calendar helpers.

pub mod calendar;
#[cfg(test)]
mod tests;

use crate::i18n::t;
use crate::plugins::{ShellPlugin, ShellPluginDescriptor};

/// Stable identifier of the journal shell plugin.
pub const JOURNAL_ID: &str = "journal";

/// Journal shell plugin descriptor implementation.
pub struct JournalPlugin;

impl ShellPlugin for JournalPlugin {
    fn descriptor(&self) -> ShellPluginDescriptor {
        ShellPluginDescriptor::new(
            JOURNAL_ID,
            t("Journal"),
            t("Open daily journal entries and show a calendar view in the sidebar"),
            true,
        )
    }
}
