//! Built-in table-of-contents side-panel capability.
//!
//! The `toc` capability derives a structured Contents side panel from the
//! parsed document headings. Entries reference heading ordinals so duplicate
//! headings remain distinct without slug collisions.

use crate::i18n::t;

use crate::capabilities::{
    Capability, CapabilityDescriptor, PageContext, SidePanel, SidePanelAction, SidePanelEntry,
};
use crate::document::markdown::collect_headings;

/// Capability contributing the Read-view table of contents side panel.
#[derive(Debug, Clone, Copy, Default)]
pub struct TocCapability;

impl Capability for TocCapability {
    fn descriptor(&self) -> CapabilityDescriptor {
        CapabilityDescriptor::new(
            "toc",
            t("Table of Contents"),
            t("Show a collapsible table of contents side panel beside the page"),
            true,
        )
    }

    fn side_panel(&self, context: &PageContext<'_>) -> Option<SidePanel> {
        let entries: Vec<SidePanelEntry> = collect_headings(context.document)
            .into_iter()
            .filter(|heading| !heading.text.is_empty())
            .map(|heading| SidePanelEntry {
                label: heading.text,
                level: heading.level,
                action: SidePanelAction::HeadingAnchor {
                    ordinal: heading.ordinal,
                },
            })
            .collect();
        if entries.is_empty() {
            return None;
        }
        Some(SidePanel {
            id: "toc".to_owned(),
            title: t("Contents"),
            entries,
        })
    }
}

#[cfg(test)]
mod tests;
