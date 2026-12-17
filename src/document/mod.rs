//! Markdown document model, note file codec, preview rendering, and SVG rasterization.
//!
//! This module groups the UI-independent document pipeline:
//!
//! - [`markdown`] parses strict `CommonMark` into a block and inline tree with
//!   source ranges for links and task markers.
//! - [`note`] parses, serializes, loads, drafts, and atomically saves note files
//!   with YAML front matter.
//! - [`preview`] renders a parsed document into styled preview runs and
//!   declarative extension elements for GTK.
//! - [`source`] derives non-overlapping styled source ranges and link targets
//!   from raw Markdown for Edit-view presentation without changing note bytes.
//! - [`syntax`] tokenizes fenced code blocks for semantic syntax highlighting.
//! - [`svg`] rasterizes declarative SVG preview elements for the GTK layer.

pub mod markdown;
pub mod note;
pub mod preview;
pub mod source;
pub mod svg;
pub mod syntax;
