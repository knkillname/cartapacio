use super::TocCapability;
use crate::capabilities::{
    Capability, FeatureSet, PageContext, RequestedPreferences, SidePanel, SidePanelAction,
    SidePanelEntry,
};
use crate::document::markdown::parse_markdown;

fn panel(markdown: &str) -> Option<SidePanel> {
    let document = parse_markdown(markdown);
    let context = PageContext {
        document: &document,
        relative_path: None,
        note: None,
        notebook_root: None,
        notebook: None,
    };
    TocCapability.side_panel(&context)
}

fn entries(markdown: &str) -> Vec<SidePanelEntry> {
    panel(markdown).map_or_else(Vec::new, |panel| panel.entries)
}

fn heading(label: &str, level: u8, ordinal: usize) -> SidePanelEntry {
    SidePanelEntry {
        label: label.to_owned(),
        level,
        action: SidePanelAction::HeadingAnchor { ordinal },
    }
}

#[test]
fn toc_descriptor_is_enabled_by_default() {
    let descriptor = TocCapability.descriptor();
    assert_eq!(descriptor.id, "toc");
    assert_eq!(descriptor.label, "Table of Contents");
    assert!(descriptor.description.contains("side panel"));
    assert!(descriptor.default_enabled);
    assert!(descriptor.availability.is_available());
}

#[test]
fn headings_keep_document_order_levels_and_ordinals() {
    let panel = panel("# First\n\n## Second\n\ntext\n\n# Third").expect("toc side panel");
    assert_eq!(panel.id, "toc");
    assert_eq!(panel.title, "Contents");
    assert_eq!(
        panel.entries,
        vec![
            heading("First", 1, 0),
            heading("Second", 2, 1),
            heading("Third", 1, 2),
        ]
    );
}

#[test]
fn duplicate_headings_are_distinct_entries() {
    let entries = entries("# Same\n\n# Same");
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0], heading("Same", 1, 0));
    assert_eq!(entries[1], heading("Same", 1, 1));
}

#[test]
fn empty_headings_are_skipped_but_keep_later_ordinals() {
    assert_eq!(entries("#\n\n## Visible"), vec![heading("Visible", 2, 1)]);
}

#[test]
fn documents_without_headings_omit_the_side_panel() {
    assert!(panel("Plain paragraph only").is_none());
    assert!(panel("#\n").is_none());
}

#[test]
fn code_block_heading_lines_are_ignored() {
    assert!(panel("```md\n# Not a heading\n```").is_none());
}

#[test]
fn rerendering_after_heading_edits_updates_entries() {
    assert_eq!(
        entries("# Old Title\n\n## Old Section"),
        vec![heading("Old Title", 1, 0), heading("Old Section", 2, 1)]
    );
    assert_eq!(
        entries("# New Title\n\n## New Section"),
        vec![heading("New Title", 1, 0), heading("New Section", 2, 1)]
    );
}

#[test]
fn disabled_capability_contributes_nothing_through_feature_set() {
    let document = parse_markdown("# Heading");
    let context = PageContext {
        document: &document,
        relative_path: None,
        note: None,
        notebook_root: None,
        notebook: None,
    };
    assert!(FeatureSet::empty().side_panel(&context).is_none());

    let mut requested = RequestedPreferences::default();
    assert!(requested.set_requested("toc", true));
    let features = FeatureSet::from_requested(&requested);
    assert!(features.side_panel(&context).is_some());
}
