//! Core, UI-independent library for Cartapacio.
//!
//! Cartapacio treats an ordinary folder as a Markdown notebook. This crate
//! contains the parsing, note-file handling, notebook management, link,
//! journal, task, and persisted-state logic used by the GTK front end:
//!
//! - [`document`] groups Markdown parsing, the note file codec, preview
//!   rendering, and SVG rasterization:
//!   - [`document::note`] parses, serializes, loads, drafts, and atomically
//!     saves note files with YAML front matter.
//!   - [`document::markdown`] parses strict `CommonMark` into a block and inline
//!     tree with source ranges for links.
//!   - [`document::preview`] renders that tree into styled preview runs and
//!     declarative extension elements for GTK.
//!   - [`document::syntax`] tokenizes fenced code blocks for semantic syntax
//!     highlighting.
//!   - [`document::svg`] rasterizes declarative SVG preview elements for the GTK
//!     layer.
//! - [`notebook`] groups notebook management and workflows:
//!   - scans unified page trees and creates, renames, moves, deletes, and
//!     restores pages, folders, and notes as subtrees.
//!   - [`notebook::config`] reads optional `cartapacio.toml` notebook
//!     configuration, validates settings per key, and updates files without
//!     losing formatting.
//!   - [`notebook::settings`] resolves effective per-notebook settings by
//!     overlaying notebook overrides on app-wide preferences.
//!   - [`notebook::initial_page`] resolves or prepares the initial page opened
//!     with a notebook from its configuration, namesake page, or missing-page
//!     creation.
//!   - [`notebook::journal`] derives dated journal paths and creates journal
//!     notes.
//!   - [`notebook::links`] resolves internal and external Markdown links,
//!     including implicit directory pages, maintains back/forward history, and
//!     rewrites internal links after page subtree moves.
//!   - [`notebook::tasks`] extracts Markdown task list items, collects pending
//!     tasks, and marks them complete.
//! - [`i18n`] provides gettext-based localization helpers and locale catalog
//!   resolution shared by GTK-free core modules and the GTK front end.
//! - [`capabilities`] registers compile-time opt-in Markdown capabilities and
//!   resolves active preferences into feature sets, preview contributions,
//!   side-panel content, and Properties page-detail sections.
//! - [`plugins`] registers compile-time optional shell plugins and resolves
//!   active plugin state separately from Markdown capabilities.
//! - [`storage`] persists app-wide state outside notebooks:
//!   - [`storage::preferences`] persists app-wide capability and plugin toggles.
//!   - [`storage::state`] loads and saves window and last-notebook state.
//! - [`theme`] defines UI-independent Read-view typography, color, and palette
//!   tokens shared by the GTK Read view, LaTeX math, and Mermaid diagrams.
//!
//! All filesystem paths inside a notebook are validated to stay within the
//! notebook root and to avoid symlinks and hidden entries.

#![warn(missing_docs)]

pub mod capabilities;
pub mod document;
pub mod i18n;
pub mod notebook;
pub mod plugins;
pub mod storage;
pub mod theme;

#[cfg(test)]
#[allow(missing_docs)]
mod test_support;
