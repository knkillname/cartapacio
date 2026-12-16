//! Core, UI-independent library for Cartapacio.
//!
//! Cartapacio treats an ordinary folder as a Markdown notebook. This crate
//! contains the parsing, note-file handling, notebook management, link,
//! journal, task, and persisted-state logic used by the GTK front end:
//!
//! - [`note`] parses, serializes, loads, drafts, and atomically saves note
//!   files with YAML front matter.
//! - [`notebook`] scans unified page trees and creates, renames, moves,
//!   deletes, and restores pages, folders, and notes as subtrees.
//! - [`notebook_config`] reads optional `cartapacio.toml` notebook
//!   configuration, validates settings per key, and updates files without
//!   losing formatting.
//! - [`notebook_settings`] resolves effective per-notebook settings by
//!   overlaying notebook overrides on app-wide preferences.
//! - [`capabilities`] registers compile-time opt-in Markdown capabilities and
//!   resolves active preferences into feature sets, preview contributions,
//!   side-panel content, and Properties page-detail sections.
//! - [`plugins`] registers compile-time optional shell plugins and resolves
//!   active plugin state separately from Markdown capabilities.
//! - [`preferences`] persists app-wide capability and plugin toggles outside notebooks.
//! - [`markdown`] parses strict `CommonMark` into a block and inline tree with
//!   source ranges for links.
//! - [`preview`] renders that tree into styled preview runs and declarative
//!   extension elements for GTK.
//! - [`links`] resolves internal and external Markdown links, including
//!   implicit directory pages, maintains back/forward history, and rewrites
//!   internal links after page subtree moves.
//! - [`tasks`] extracts Markdown task list items, collects pending tasks, and
//!   marks them complete.
//! - [`initial_page`] resolves or prepares the initial page opened with a
//!   notebook from its configuration, namesake page, or missing-page creation.
//! - [`journal`] derives dated journal paths and creates journal notes.
//! - [`state`] loads and saves window and last-notebook state outside the
//!   notebook folder.
//! - [`svg`] rasterizes declarative SVG preview elements for the GTK layer.
//! - [`typography`] defines UI-independent Read-view typography and palette
//!   tokens shared by the GTK Read view, LaTeX math, and Mermaid diagrams.
//!
//! All filesystem paths inside a notebook are validated to stay within the
//! notebook root and to avoid symlinks and hidden entries.

#![warn(missing_docs)]

pub mod capabilities;
pub mod initial_page;
pub mod journal;
pub mod links;
pub mod markdown;
pub mod note;
pub mod notebook;
pub mod notebook_config;
pub mod notebook_settings;
pub mod plugins;
pub mod preferences;
pub mod preview;
pub mod state;
pub mod svg;
pub mod tasks;
pub mod typography;

#[cfg(test)]
#[allow(missing_docs)]
mod test_support;
