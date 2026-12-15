//! Built-in table-of-contents page extra capability.
//!
//! The `toc` capability derives a collapsible Contents section from the parsed
//! document headings. Entries reference heading ordinals so duplicate headings
//! remain distinct without slug collisions.

use crate::capabilities::{
    Capability, CapabilityDescriptor, PageContext, PageExtra, PageExtraAction, PageExtraEntry,
    PageExtraPlacement, PageExtraSection,
};
use crate::markdown::collect_headings;

/// Capability contributing the Read-view table of contents.
#[derive(Debug, Clone, Copy, Default)]
pub struct TocCapability;

impl Capability for TocCapability {
    fn descriptor(&self) -> CapabilityDescriptor {
        CapabilityDescriptor::new(
            "toc",
            "Table of Contents",
            "Show a collapsible contents list above the page body",
            false,
        )
    }

    fn page_extras(&self, context: &PageContext<'_>) -> Vec<PageExtra> {
        let entries: Vec<PageExtraEntry> = collect_headings(context.document)
            .into_iter()
            .filter(|heading| !heading.text.is_empty())
            .map(|heading| PageExtraEntry {
                label: heading.text,
                detail: None,
                level: heading.level,
                action: PageExtraAction::HeadingAnchor {
                    ordinal: heading.ordinal,
                },
            })
            .collect();
        if entries.is_empty() {
            return Vec::new();
        }
        vec![PageExtra {
            id: "toc".to_owned(),
            title: "Contents".to_owned(),
            placement: PageExtraPlacement::BeforeBody,
            collapsible: true,
            expanded: true,
            sections: vec![PageExtraSection {
                title: None,
                entries,
                empty_text: None,
            }],
        }]
    }
}

#[cfg(test)]
mod tests {
    use super::TocCapability;
    use crate::capabilities::{
        Capability, FeatureSet, PageContext, PageExtraAction, PageExtraPlacement,
        RequestedPreferences,
    };
    use crate::markdown::parse_markdown;

    fn extras(markdown: &str) -> Vec<crate::capabilities::PageExtra> {
        let document = parse_markdown(markdown);
        let context = PageContext {
            document: &document,
            relative_path: None,
            note: None,
            notebook_root: None,
            notebook: None,
        };
        TocCapability.page_extras(&context)
    }

    #[test]
    fn toc_descriptor_is_disabled_by_default() {
        let descriptor = TocCapability.descriptor();
        assert_eq!(descriptor.id, "toc");
        assert_eq!(descriptor.label, "Table of Contents");
        assert!(!descriptor.default_enabled);
        assert!(descriptor.availability.is_available());
    }

    #[test]
    fn headings_keep_document_order_levels_and_ordinals() {
        let extras = extras("# First\n\n## Second\n\ntext\n\n# Third");
        assert_eq!(extras.len(), 1);
        let extra = &extras[0];
        assert_eq!(extra.id, "toc");
        assert_eq!(extra.title, "Contents");
        assert_eq!(extra.placement, PageExtraPlacement::BeforeBody);
        assert!(extra.collapsible);
        assert!(extra.expanded);
        let entries = &extra.sections[0].entries;
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].label, "First");
        assert_eq!(entries[0].level, 1);
        assert_eq!(
            entries[0].action,
            PageExtraAction::HeadingAnchor { ordinal: 0 }
        );
        assert_eq!(entries[1].label, "Second");
        assert_eq!(entries[1].level, 2);
        assert_eq!(
            entries[1].action,
            PageExtraAction::HeadingAnchor { ordinal: 1 }
        );
        assert_eq!(entries[2].label, "Third");
        assert_eq!(entries[2].level, 1);
        assert_eq!(
            entries[2].action,
            PageExtraAction::HeadingAnchor { ordinal: 2 }
        );
    }

    #[test]
    fn duplicate_headings_are_distinct_entries() {
        let extras = extras("# Same\n\n# Same");
        let entries = &extras[0].sections[0].entries;
        assert_eq!(entries.len(), 2);
        assert_eq!(
            entries[0].action,
            PageExtraAction::HeadingAnchor { ordinal: 0 }
        );
        assert_eq!(
            entries[1].action,
            PageExtraAction::HeadingAnchor { ordinal: 1 }
        );
    }

    #[test]
    fn empty_headings_are_skipped_but_keep_later_ordinals() {
        let extras = extras("#\n\n## Visible");
        let entries = &extras[0].sections[0].entries;
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].label, "Visible");
        assert_eq!(
            entries[0].action,
            PageExtraAction::HeadingAnchor { ordinal: 1 }
        );
    }

    #[test]
    fn documents_without_headings_omit_the_section() {
        assert_eq!(extras("Plain paragraph only"), Vec::new());
        assert_eq!(extras("#\n"), Vec::new());
    }

    #[test]
    fn code_block_heading_lines_are_ignored() {
        let extras = extras("```md\n# Not a heading\n```");
        assert_eq!(extras, Vec::new());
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
        assert_eq!(FeatureSet::empty().page_extras(&context), Vec::new());

        let mut requested = RequestedPreferences::default();
        assert!(requested.set_requested("toc", true));
        let features = FeatureSet::from_requested(&requested);
        assert_eq!(features.page_extras(&context).len(), 1);
    }
}
