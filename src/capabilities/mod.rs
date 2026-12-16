//! Compile-time registry of optional Markdown capabilities.
//!
//! Capabilities are registered statically in [`CAPABILITIES`]. Each capability
//! exposes a [`CapabilityDescriptor`] and may contribute parser options,
//! declarative preview elements, structured side-panel content, or structured
//! page-detail sections rendered in the Properties dialog. Core capability
//! modules stay independent from GTK so behavior can be tested headlessly and
//! rendered generically by the front end.
//!
//! The registry is intentionally a compile-time list: there is no dynamic
//! loader, plugin ABI, or runtime code loading.

use std::path::{Path, PathBuf};

use pulldown_cmark::Options;

use crate::markdown::{Block, Document, Inline};
use crate::note::Note;
use crate::notebook::Notebook;
use crate::preview::{PreviewContext, PreviewElement};

pub mod math;
pub mod math_renderer;
pub mod mermaid;
pub mod mermaid_renderer;
pub mod page_information;
pub mod toc;

/// Compile-time ordered list of all capabilities compiled into the app.
pub static CAPABILITIES: &[&dyn Capability] = &[
    &toc::TocCapability,
    &math::MathCapability,
    &mermaid::MermaidCapability,
    &page_information::PageInformationCapability,
];

/// Availability of a capability in the running build.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Availability {
    /// The capability can be enabled and contributes its behavior.
    Available,
    /// The capability cannot run in this build, with a short accessible reason.
    Unavailable(String),
}

impl Availability {
    /// Reports whether the capability is available.
    #[must_use]
    pub const fn is_available(&self) -> bool {
        matches!(self, Self::Available)
    }

    /// Returns the short user-facing reason when the capability is unavailable.
    #[must_use]
    pub const fn reason(&self) -> Option<&str> {
        match self {
            Self::Available => None,
            Self::Unavailable(reason) => Some(reason.as_str()),
        }
    }
}

/// Metadata describing one registered capability.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CapabilityDescriptor {
    /// Stable kebab-case capability identifier.
    pub id: String,
    /// Header-capitalized label shown in Preferences.
    pub label: String,
    /// Short description of the capability's Read-view behavior.
    pub description: String,
    /// Whether the capability is requested when no preference is saved.
    pub default_enabled: bool,
    /// Whether the capability is available in this build.
    pub availability: Availability,
}

impl CapabilityDescriptor {
    /// Creates a descriptor with an available status.
    #[must_use]
    pub fn new(
        id: impl Into<String>,
        label: impl Into<String>,
        description: impl Into<String>,
        default_enabled: bool,
    ) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            description: description.into(),
            default_enabled,
            availability: Availability::Available,
        }
    }

    /// Returns a copy of this descriptor marked unavailable with `reason`.
    #[must_use]
    pub fn unavailable(mut self, reason: impl Into<String>) -> Self {
        self.availability = Availability::Unavailable(reason.into());
        self
    }
}

/// Errors found while validating capability descriptors.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum RegistryError {
    /// A descriptor identifier is empty or is not stable kebab-case.
    #[error("invalid capability identifier `{0}`")]
    InvalidIdentifier(String),
    /// Two descriptors use the same identifier.
    #[error("duplicate capability identifier `{0}`")]
    DuplicateIdentifier(String),
    /// A descriptor label or description is empty.
    #[error("capability `{0}` has an empty label or description")]
    EmptyMetadata(String),
    /// An unavailable capability lacks a user-facing reason.
    #[error("unavailable capability `{0}` has no reason")]
    MissingAvailabilityReason(String),
}

/// Contract implemented by one compile-time Markdown capability.
pub trait Capability: Sync {
    /// Returns the capability's static descriptor.
    fn descriptor(&self) -> CapabilityDescriptor;

    /// Returns parser options contributed when the capability is active.
    fn parser_options(&self) -> Options {
        Options::empty()
    }

    /// Optionally replaces one inline node with a declarative preview element.
    fn preview_inline(
        &self,
        _inline: &Inline,
        _context: &PreviewContext,
    ) -> Option<PreviewElement> {
        None
    }

    /// Optionally replaces one block node with a declarative preview element.
    fn preview_block(&self, _block: &Block, _context: &PreviewContext) -> Option<PreviewElement> {
        None
    }

    /// Optionally contributes structured side-panel content for the current page.
    fn side_panel(&self, _context: &PageContext<'_>) -> Option<SidePanel> {
        None
    }

    /// Returns structured page-detail sections rendered in the Properties dialog.
    fn page_details(&self, _context: &PageContext<'_>) -> Vec<PageDetail> {
        Vec::new()
    }
}

/// Returns descriptors for every compiled capability in registry order.
#[must_use]
pub fn registry_descriptors() -> Vec<CapabilityDescriptor> {
    CAPABILITIES
        .iter()
        .map(|capability| capability.descriptor())
        .collect()
}

/// Finds a compiled capability descriptor by stable identifier.
#[must_use]
pub fn descriptor_for(id: &str) -> Option<CapabilityDescriptor> {
    CAPABILITIES
        .iter()
        .map(|capability| capability.descriptor())
        .find(|descriptor| descriptor.id == id)
}

/// Validates descriptors for unique kebab-case identifiers and non-empty metadata.
///
/// # Errors
///
/// Returns the first [`RegistryError`] describing an invalid descriptor.
pub fn validate_descriptors(descriptors: &[CapabilityDescriptor]) -> Result<(), RegistryError> {
    let mut seen = std::collections::BTreeSet::new();
    for descriptor in descriptors {
        if !is_kebab_case(&descriptor.id) {
            return Err(RegistryError::InvalidIdentifier(descriptor.id.clone()));
        }
        if !seen.insert(descriptor.id.as_str()) {
            return Err(RegistryError::DuplicateIdentifier(descriptor.id.clone()));
        }
        if descriptor.label.trim().is_empty() || descriptor.description.trim().is_empty() {
            return Err(RegistryError::EmptyMetadata(descriptor.id.clone()));
        }
        if let Availability::Unavailable(reason) = &descriptor.availability
            && reason.trim().is_empty()
        {
            return Err(RegistryError::MissingAvailabilityReason(
                descriptor.id.clone(),
            ));
        }
    }
    Ok(())
}

/// Returns whether `value` is a non-empty lowercase kebab-case identifier.
pub(crate) fn is_kebab_case(value: &str) -> bool {
    !value.is_empty()
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.contains("--")
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

/// Requested enabled/disabled state for every known capability and shell plugin.
///
/// Requested state is persisted independently from availability: an
/// unavailable capability or plugin keeps its user preference and applies it
/// again once available.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RequestedPreferences {
    requested: std::collections::BTreeMap<String, bool>,
}

impl Default for RequestedPreferences {
    fn default() -> Self {
        let mut requested = Self::from_descriptors(&registry_descriptors());
        for descriptor in crate::plugins::registry_descriptors() {
            requested
                .requested
                .insert(descriptor.id, descriptor.default_enabled);
        }
        requested
    }
}

impl RequestedPreferences {
    /// Builds requested defaults from the supplied capability descriptors.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::capabilities::RequestedPreferences;
    /// use cartapacio::plugins::TASKS_EXPLORER_ID;
    ///
    /// let mut preferences = RequestedPreferences::default();
    /// assert!(preferences.is_requested(TASKS_EXPLORER_ID));
    /// assert!(preferences.set_requested(TASKS_EXPLORER_ID, false));
    /// assert!(!preferences.is_requested(TASKS_EXPLORER_ID));
    /// ```
    #[must_use]
    pub fn from_descriptors(descriptors: &[CapabilityDescriptor]) -> Self {
        let requested = descriptors
            .iter()
            .map(|descriptor| (descriptor.id.clone(), descriptor.default_enabled))
            .collect();
        Self { requested }
    }

    /// Returns whether the capability or shell plugin was requested as enabled.
    ///
    /// Unknown identifiers are treated as disabled.
    #[must_use]
    pub fn is_requested(&self, id: &str) -> bool {
        self.requested.get(id).copied().unwrap_or(false)
    }

    /// Updates a known capability or shell plugin requested state, ignoring unknown identifiers.
    ///
    /// Returns whether the identifier exists in the preferences map.
    pub fn set_requested(&mut self, id: &str, enabled: bool) -> bool {
        self.requested.get_mut(id).is_some_and(|value| {
            *value = enabled;
            true
        })
    }

    /// Iterates known capability and shell plugin identifiers and requested states in sorted order.
    pub fn iter(&self) -> impl Iterator<Item = (&str, bool)> {
        self.requested
            .iter()
            .map(|(id, enabled)| (id.as_str(), *enabled))
    }
}

/// Resolved active capabilities for parsing, preview rendering, and page details.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct FeatureSet {
    active: std::collections::BTreeSet<String>,
}

impl FeatureSet {
    /// Returns an empty feature set used for strict baseline parsing and rendering.
    #[must_use]
    pub fn empty() -> Self {
        Self::default()
    }

    /// Resolves active capabilities from requested preferences and descriptors.
    ///
    /// A capability is active only when requested and available; unknown
    /// requested identifiers are ignored.
    #[must_use]
    pub fn resolve(descriptors: &[CapabilityDescriptor], requested: &RequestedPreferences) -> Self {
        let active = descriptors
            .iter()
            .filter(|descriptor| {
                descriptor.availability.is_available() && requested.is_requested(&descriptor.id)
            })
            .map(|descriptor| descriptor.id.clone())
            .collect();
        Self { active }
    }

    /// Resolves active capabilities against the compiled registry.
    #[must_use]
    pub fn from_requested(requested: &RequestedPreferences) -> Self {
        Self::resolve(&registry_descriptors(), requested)
    }

    /// Reports whether a capability is active.
    #[must_use]
    pub fn is_active(&self, id: &str) -> bool {
        self.active.contains(id)
    }

    /// Returns active capability identifiers in sorted order.
    #[must_use]
    pub fn active_ids(&self) -> Vec<&str> {
        self.active.iter().map(String::as_str).collect()
    }

    /// Combines active capabilities' parser options with the strict baseline.
    #[must_use]
    pub fn parser_options(&self) -> Options {
        let mut options = Options::empty();
        for capability in CAPABILITIES {
            if self.is_active(&capability.descriptor().id) {
                options |= capability.parser_options();
            }
        }
        options
    }

    /// Finds the first active capability contributing a preview element for an inline node.
    #[must_use]
    pub fn preview_inline(
        &self,
        inline: &Inline,
        context: &PreviewContext,
    ) -> Option<PreviewElement> {
        CAPABILITIES
            .iter()
            .filter(|capability| self.is_active(&capability.descriptor().id))
            .find_map(|capability| capability.preview_inline(inline, context))
    }

    /// Finds the first active capability contributing a preview element for a block.
    #[must_use]
    pub fn preview_block(&self, block: &Block, context: &PreviewContext) -> Option<PreviewElement> {
        CAPABILITIES
            .iter()
            .filter(|capability| self.is_active(&capability.descriptor().id))
            .find_map(|capability| capability.preview_block(block, context))
    }

    /// Finds the first active capability contributing side-panel content.
    #[must_use]
    pub fn side_panel(&self, context: &PageContext<'_>) -> Option<SidePanel> {
        CAPABILITIES
            .iter()
            .filter(|capability| self.is_active(&capability.descriptor().id))
            .find_map(|capability| capability.side_panel(context))
    }

    /// Collects page-detail sections from active capabilities in registry order.
    #[must_use]
    pub fn page_details(&self, context: &PageContext<'_>) -> Vec<PageDetail> {
        CAPABILITIES
            .iter()
            .filter(|capability| self.is_active(&capability.descriptor().id))
            .flat_map(|capability| capability.page_details(context))
            .collect()
    }
}

/// Structured side panel rendered beside the Read view for the current page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SidePanel {
    /// Stable side-panel identifier.
    pub id: String,
    /// Header-capitalized panel title.
    pub title: String,
    /// Entries in display order.
    pub entries: Vec<SidePanelEntry>,
}

/// One navigable or informational entry in a side panel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SidePanelEntry {
    /// Primary label shown for the entry.
    pub label: String,
    /// Indentation level used for hierarchical entries such as headings.
    pub level: u8,
    /// Action performed when activating the entry.
    pub action: SidePanelAction,
}

/// Action triggered by activating a side-panel entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SidePanelAction {
    /// Scrolls to and focuses the heading with the given rendered ordinal.
    HeadingAnchor {
        /// Zero-based document-order heading ordinal.
        ordinal: usize,
    },
    /// Read-only data with no activation behavior.
    None,
}

/// Structured page detail rendered in the Properties dialog.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageDetail {
    /// Stable detail identifier.
    pub id: String,
    /// Header-capitalized section title.
    pub title: String,
    /// Whether the section starts collapsed or expanded when collapsible.
    pub collapsible: bool,
    /// Whether a collapsible section starts expanded.
    pub expanded: bool,
    /// Sections rendered inside the detail in display order.
    pub sections: Vec<PageDetailSection>,
}

/// One titled or untitled group of page-detail entries.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageDetailSection {
    /// Optional group heading.
    pub title: Option<String>,
    /// Entries in display order.
    pub entries: Vec<PageDetailEntry>,
    /// Accessible message shown when the group has no entries.
    pub empty_text: Option<String>,
}

/// One row in a page-detail section.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageDetailEntry {
    /// Primary label shown for the entry.
    pub label: String,
    /// Optional secondary detail or value.
    pub detail: Option<String>,
    /// Indentation level used for hierarchical entries.
    pub level: u8,
    /// Action performed when activating the entry.
    pub action: PageDetailAction,
}

/// Action triggered by activating a page-detail entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PageDetailAction {
    /// Opens a notebook-relative page through the normal navigation flow.
    OpenPage {
        /// Notebook-relative page content path.
        relative_path: PathBuf,
    },
    /// Read-only data with no activation behavior.
    None,
}

/// UI-independent context used to compute page details and side-panel contributions.
#[derive(Debug, Clone, Copy)]
pub struct PageContext<'a> {
    /// Parsed note document.
    pub document: &'a Document,
    /// Notebook-relative content path of the open page.
    pub relative_path: Option<&'a Path>,
    /// Loaded note metadata and body for the open page.
    pub note: Option<&'a Note>,
    /// Canonical notebook root.
    pub notebook_root: Option<&'a Path>,
    /// Current notebook snapshot.
    pub notebook: Option<&'a Notebook>,
}

/// Convenience constructor for a page context without notebook metadata.
#[must_use]
pub const fn page_context(document: &Document) -> PageContext<'_> {
    PageContext {
        document,
        relative_path: None,
        note: None,
        notebook_root: None,
        notebook: None,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        Availability, CAPABILITIES, CapabilityDescriptor, FeatureSet, PageContext,
        RequestedPreferences, descriptor_for, registry_descriptors, validate_descriptors,
    };
    use crate::markdown::parse_markdown;

    #[test]
    fn compiled_registry_is_valid_and_contains_toc() {
        assert!(validate_descriptors(&registry_descriptors()).is_ok());
        let toc = descriptor_for("toc").expect("toc descriptor");
        assert_eq!(toc.id, "toc");
        assert_eq!(toc.label, "Table of Contents");
        assert!(toc.default_enabled);
        assert!(toc.availability.is_available());
        assert!(!CAPABILITIES.is_empty());
    }

    #[test]
    fn descriptor_defaults_are_registered_for_every_capability_and_plugin() {
        let preferences = RequestedPreferences::default();
        for descriptor in registry_descriptors() {
            assert_eq!(
                preferences.is_requested(&descriptor.id),
                descriptor.default_enabled
            );
            assert!(preferences.is_requested(&descriptor.id));
        }
        assert!(preferences.is_requested(crate::plugins::TASKS_EXPLORER_ID));
        assert!(!preferences.is_requested("unknown"));
    }

    #[test]
    fn validation_rejects_duplicates_and_invalid_identifiers() {
        let valid = CapabilityDescriptor::new("valid-id", "Valid", "Description", false);
        assert!(validate_descriptors(std::slice::from_ref(&valid)).is_ok());

        let duplicate = vec![valid.clone(), valid];
        assert!(validate_descriptors(&duplicate).is_err());

        for id in [
            "",
            "Upper",
            "with space",
            "-leading",
            "trailing-",
            "double--dash",
        ] {
            let invalid = CapabilityDescriptor::new(id, "Valid", "Description", false);
            assert!(validate_descriptors(&[invalid]).is_err(), "id {id:?}");
        }

        let empty_label = CapabilityDescriptor::new("id", " ", "Description", false);
        assert!(validate_descriptors(&[empty_label]).is_err());

        let missing_reason =
            CapabilityDescriptor::new("id", "Valid", "Description", false).unavailable(" ");
        assert!(validate_descriptors(&[missing_reason]).is_err());
    }

    #[test]
    fn resolution_ignores_unknown_ids_and_unavailable_capabilities() {
        let available = CapabilityDescriptor::new("toc", "Table of Contents", "Desc", false);
        let unavailable = CapabilityDescriptor::new("math", "LaTeX Math", "Desc", false)
            .unavailable("Renderer missing");
        let descriptors = vec![available, unavailable];
        let mut requested = RequestedPreferences::from_descriptors(&descriptors);
        assert!(requested.set_requested("toc", true));
        assert!(requested.set_requested("math", true));
        assert!(!requested.set_requested("unknown", true));

        let features = FeatureSet::resolve(&descriptors, &requested);
        assert!(features.is_active("toc"));
        assert!(!features.is_active("math"));
        assert!(requested.is_requested("math"));

        let recovered_descriptors = vec![
            CapabilityDescriptor::new("toc", "Table of Contents", "Desc", false),
            CapabilityDescriptor::new("math", "LaTeX Math", "Desc", false),
        ];
        let recovered = FeatureSet::resolve(&recovered_descriptors, &requested);
        assert!(recovered.is_active("math"));
    }

    #[test]
    fn availability_reports_reason_only_when_unavailable() {
        let available = CapabilityDescriptor::new("id", "Label", "Desc", false);
        assert!(available.availability.is_available());
        assert_eq!(available.availability.reason(), None);

        let unavailable = available.unavailable("Not built");
        assert!(!unavailable.availability.is_available());
        assert_eq!(unavailable.availability.reason(), Some("Not built"));
        assert_eq!(
            Availability::Unavailable("Why".to_owned()).reason(),
            Some("Why")
        );
    }

    #[test]
    fn disabled_capabilities_contribute_nothing() {
        let features = FeatureSet::empty();
        let document = parse_markdown("# Title\n\nBody");
        let context = PageContext {
            document: &document,
            relative_path: None,
            note: None,
            notebook_root: None,
            notebook: None,
        };
        assert_eq!(features.page_details(&context), Vec::new());
        assert!(features.side_panel(&context).is_none());
        assert!(!features.is_active("toc"));
        assert_eq!(features.active_ids(), Vec::<&str>::new());
    }
}
