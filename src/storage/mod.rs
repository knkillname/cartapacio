//! Persistence outside notebook folders.
//!
//! This module groups app-wide preferences and window/notebook state, both
//! stored under XDG config/state locations with atomic writes and safe
//! fallbacks.

pub mod preferences;
pub mod state;
