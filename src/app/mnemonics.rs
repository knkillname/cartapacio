//! Access-key (mnemonic) allocation and GTK label helpers for UI surfaces.
//!
//! Each dialog or window surface owns one [`MnemonicAllocator`] so its labelled
//! controls receive unique access keys. Explicit accessible names are always set
//! from the plain label without mnemonic markers, while visible labels keep the
//! underscore marker that GTK renders as an underlined access key.

use std::collections::BTreeSet;

use adw::prelude::*;
use gtk4 as gtk;
use libadwaita as adw;

use super::set_accessible_label;

/// Tracks access keys already assigned within one window or dialog surface.
#[derive(Debug, Clone, Default)]
pub(super) struct MnemonicAllocator {
    used: BTreeSet<char>,
}

impl MnemonicAllocator {
    /// Creates an allocator with no assigned access keys.
    pub(super) fn new() -> Self {
        Self::default()
    }

    /// Reserves a unique ASCII mnemonic present in `label`, preferring `preferred`.
    pub(super) fn claim(&mut self, label: &str, preferred: Option<char>) -> Option<char> {
        let mut candidates = Vec::new();
        if let Some(preferred) = preferred
            && let Some(character) = matching_character(label, preferred)
        {
            candidates.push(character);
        }
        append_candidates(&mut candidates, label);
        for character in candidates {
            let key = character.to_ascii_lowercase();
            if self.used.insert(key) {
                return Some(character);
            }
        }
        None
    }
}

/// Returns the label character matching `preferred` ignoring ASCII case.
fn matching_character(label: &str, preferred: char) -> Option<char> {
    preferred
        .is_ascii_alphabetic()
        .then(|| {
            label
                .chars()
                .find(|character| character.eq_ignore_ascii_case(&preferred))
        })
        .flatten()
}

/// Appends label letters in HIG preference order without case duplicates.
fn append_candidates(candidates: &mut Vec<char>, label: &str) {
    let mut seen: BTreeSet<char> = candidates.iter().map(char::to_ascii_lowercase).collect();
    let mut consonants = Vec::new();
    let mut vowels = Vec::new();
    let mut thin = Vec::new();
    for character in label.chars().filter(char::is_ascii_alphabetic) {
        if !seen.insert(character.to_ascii_lowercase()) {
            continue;
        }
        let lower = character.to_ascii_lowercase();
        if matches!(lower, 'i' | 'l' | 'g' | 'y') {
            thin.push(character);
        } else if matches!(lower, 'a' | 'e' | 'o' | 'u') {
            vowels.push(character);
        } else {
            consonants.push(character);
        }
    }
    candidates.extend(consonants);
    candidates.extend(vowels);
    candidates.extend(thin);
}

/// Inserts the GTK mnemonic marker `_` before the chosen label character.
pub(super) fn mnemonic_label(label: &str, mnemonic: Option<char>) -> String {
    let Some(mnemonic) = mnemonic else {
        return label.to_owned();
    };
    let Some((index, _)) = label
        .char_indices()
        .find(|(_, character)| character.eq_ignore_ascii_case(&mnemonic))
    else {
        return label.to_owned();
    };
    let mut marked = String::with_capacity(label.len() + 1);
    marked.push_str(&label[..index]);
    marked.push('_');
    marked.push_str(&label[index..]);
    marked
}

/// Configures an existing button with a mnemonic label and plain accessible name.
pub(super) fn configure_mnemonic_button(
    button: &gtk::Button,
    label: &str,
    mnemonic: Option<char>,
    accessible_label: &str,
) {
    button.set_label(&mnemonic_label(label, mnemonic));
    button.set_use_underline(true);
    set_accessible_label(button, accessible_label);
}

/// Builds a labelled button with an underlined mnemonic and plain accessible name.
pub(super) fn mnemonic_button(label: &str, mnemonic: Option<char>) -> gtk::Button {
    let button = gtk::Button::new();
    configure_mnemonic_button(&button, label, mnemonic, label);
    button
}

#[cfg(test)]
mod tests {
    use super::{MnemonicAllocator, mnemonic_label};

    #[test]
    fn cloned_allocator_preserves_reserved_keys_for_rebuilt_rows() {
        let mut base = MnemonicAllocator::new();
        assert_eq!(base.claim("Mermaid Diagrams", Some('M')), Some('M'));
        let mut first = base.clone();
        let mut second = base.clone();
        assert_eq!(first.claim("Remove", Some('R')), Some('R'));
        assert_eq!(second.claim("Remove", Some('R')), Some('R'));
        assert_eq!(second.claim("Mermaid Diagrams", None), Some('d'));
    }

    #[test]
    fn allocator_prefers_requested_letters_and_keeps_surface_keys_unique() {
        let mut allocator = MnemonicAllocator::new();
        assert_eq!(allocator.claim("Journal Folder", Some('F')), Some('F'));
        assert_eq!(allocator.claim("Journal", Some('J')), Some('J'));
        assert_eq!(allocator.claim("Remove", Some('R')), Some('R'));
        assert_eq!(allocator.claim("Remove", Some('R')), Some('m'));
    }

    #[test]
    fn allocator_avoids_thin_letters_until_needed() {
        let mut allocator = MnemonicAllocator::new();
        assert_eq!(allocator.claim("Title", Some('T')), Some('T'));
        assert_eq!(allocator.claim("Title", Some('T')), Some('e'));
        assert_eq!(allocator.claim("Edit", None), Some('d'));
    }

    #[test]
    fn mnemonic_labels_mark_matching_letters_without_duplicating_markers() {
        assert_eq!(
            mnemonic_label("Tasks Explorer", Some('E')),
            "Tasks _Explorer"
        );
        assert_eq!(
            mnemonic_label("Notebook Settings", Some('S')),
            "Notebook _Settings"
        );
        assert_eq!(mnemonic_label("Close", None), "Close");
    }

    #[test]
    fn mnemonic_labels_only_insert_one_marker_and_preserve_plain_accessible_text() {
        let cases = [
            ("Choose…", Some('h')),
            ("Close", Some('C')),
            ("Tags", Some('T')),
            ("What Links Here", Some('W')),
            ("See Also", Some('S')),
        ];
        for (label, mnemonic) in cases {
            let marked = mnemonic_label(label, mnemonic);
            assert_eq!(marked.matches('_').count(), 1);
            assert_eq!(marked.replace('_', ""), label);
            assert!(!label.contains('_'));
        }
    }
}
