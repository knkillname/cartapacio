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

    /// Reserves a unique mnemonic from `label`, preferring a translator marker then `preferred`.
    pub(super) fn claim(&mut self, label: &str, preferred: Option<char>) -> Option<char> {
        let (plain, explicit) = split_marker(label);
        let mut candidates = Vec::new();
        if let Some(explicit) = explicit {
            candidates.push(explicit);
        }
        if let Some(preferred) = preferred
            && let Some(character) = matching_character(&plain, preferred)
        {
            candidates.push(character);
        }
        append_candidates(&mut candidates, &plain);
        for character in candidates {
            if !character.is_alphabetic() {
                continue;
            }
            let key = lowercase_key(character);
            if self.used.insert(key) {
                return Some(character);
            }
        }
        None
    }
}

/// Returns the plain label without a mnemonic marker plus any explicit marker character.
fn split_marker(label: &str) -> (String, Option<char>) {
    let mut plain = String::with_capacity(label.len());
    let mut explicit = None;
    let mut characters = label.chars().peekable();
    while let Some(character) = characters.next() {
        if character == '_' {
            match characters.peek().copied() {
                Some('_') => {
                    characters.next();
                    plain.push('_');
                    continue;
                }
                Some(next) if explicit.is_none() && next.is_alphabetic() => {
                    characters.next();
                    explicit = Some(next);
                    plain.push(next);
                    continue;
                }
                _ => {}
            }
        }
        plain.push(character);
    }
    (plain, explicit)
}

/// Returns a label without its mnemonic marker for accessible names.
pub(super) fn plain_label(label: &str) -> String {
    split_marker(label).0
}

/// Returns a canonical case key for Latin and non-Latin letters.
fn lowercase_key(character: char) -> char {
    character.to_lowercase().next().unwrap_or(character)
}

/// Reports whether two characters match ignoring Unicode case.
fn same_letter(left: char, right: char) -> bool {
    lowercase_key(left) == lowercase_key(right)
}

/// Returns the label character matching `preferred` ignoring Unicode case.
fn matching_character(label: &str, preferred: char) -> Option<char> {
    preferred
        .is_alphabetic()
        .then(|| {
            label
                .chars()
                .find(|character| same_letter(*character, preferred))
        })
        .flatten()
}

/// Appends label letters in HIG preference order without case duplicates.
fn append_candidates(candidates: &mut Vec<char>, label: &str) {
    let mut seen: BTreeSet<char> = candidates.iter().map(|c| lowercase_key(*c)).collect();
    let mut consonants = Vec::new();
    let mut vowels = Vec::new();
    let mut thin = Vec::new();
    for character in label.chars().filter(|character| character.is_alphabetic()) {
        let lower = lowercase_key(character);
        if !seen.insert(lower) {
            continue;
        }
        if matches!(lower, 'i' | 'l' | 'g' | 'y') {
            thin.push(character);
        } else if matches!(
            lower,
            'a' | 'e' | 'i' | 'o' | 'u' | 'á' | 'é' | 'í' | 'ó' | 'ú' | 'à' | 'è' | 'ì' | 'ò' | 'ù'
        ) {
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
    let (plain, explicit) = split_marker(label);
    let Some(chosen) = explicit.or(mnemonic) else {
        return label.to_owned();
    };
    let Some((index, _)) = plain
        .char_indices()
        .find(|(_, character)| same_letter(*character, chosen))
    else {
        return label.to_owned();
    };
    let mut marked = String::with_capacity(plain.len() + 1);
    marked.push_str(&plain[..index]);
    marked.push('_');
    marked.push_str(&plain[index..]);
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
    configure_mnemonic_button(&button, label, mnemonic, &plain_label(label));
    button
}

#[cfg(test)]
mod tests {
    use super::{MnemonicAllocator, mnemonic_label, plain_label};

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

    #[test]
    fn allocator_supports_unicode_letters_translator_markers_and_empty_candidates() {
        let mut allocator = MnemonicAllocator::new();
        assert_eq!(allocator.claim("Configuración", Some('ó')), Some('ó'));
        assert_eq!(allocator.claim("Настройки", None), Some('Н'));
        assert_eq!(allocator.claim("Ta_gs", Some('x')), Some('g'));
        assert_eq!(allocator.claim("1234", None), None);
    }

    #[test]
    fn mnemonic_and_plain_labels_handle_explicit_and_non_latin_markers() {
        assert_eq!(mnemonic_label("Ta_gs", Some('g')), "Ta_gs");
        assert_eq!(mnemonic_label("Etiquetas", Some('E')), "_Etiquetas");
        assert_eq!(mnemonic_label("Настройки", Some('Н')), "_Настройки");
        assert_eq!(mnemonic_label("1234", None), "1234");
        assert_eq!(plain_label("Ta_gs"), "Tags");
        assert_eq!(plain_label("__literal"), "_literal");
    }

    #[test]
    fn translated_supported_locale_labels_allocate_unique_keys_and_plain_accessible_names() {
        let labels = [
            ("Configuración", Some('ó')),
            ("Préférences", Some('é')),
            ("Einstellungen", Some('E')),
            ("Configurações", Some('ç')),
            ("Impostazioni", Some('I')),
        ];
        let mut allocator = MnemonicAllocator::new();
        let mut surface_keys = std::collections::BTreeSet::new();
        for (label, preferred) in labels {
            let mnemonic = allocator
                .claim(label, preferred)
                .expect("translated label must allocate a mnemonic");
            assert!(
                surface_keys.insert(mnemonic.to_lowercase().next().expect("one lowercase char")),
                "duplicate mnemonic for {label}"
            );
            let marked = mnemonic_label(label, Some(mnemonic));
            assert_eq!(marked.matches('_').count(), 1);
            assert_eq!(marked.replace('_', ""), label);
            assert_eq!(plain_label(&marked), label);
            assert!(!plain_label(&marked).contains('_'));
        }
    }

    #[test]
    fn translated_explicit_markers_keep_plain_accessible_labels_marker_free() {
        let mut allocator = MnemonicAllocator::new();
        assert_eq!(allocator.claim("Pa_ramètres", Some('x')), Some('r'));
        assert_eq!(allocator.claim("Einstellungen", Some('E')), Some('E'));
        assert_eq!(mnemonic_label("Pa_ramètres", Some('x')), "Pa_ramètres");
        assert_eq!(plain_label("Pa_ramètres"), "Paramètres");
        assert_eq!(plain_label("Einstellungen"), "Einstellungen");
    }
}
