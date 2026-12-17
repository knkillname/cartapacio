//! Positional placeholder substitution for localized message templates.
//!
//! Templates use printf-style placeholders (`%s`, `%1$s`, `%2$d`, and
//! `%%`). The formatter is intentionally small and pure so translated
//! templates can reorder arguments without running an unsafe C variadic call.

use std::fmt;

/// Replaces positional `printf`-style placeholders in a template with arguments.
///
/// `%s` and `%d` consume arguments sequentially. `%N$s` and `%N$d` select the
/// one-based argument `N`, allowing translators to reorder values. `%%`
/// renders a literal percent sign. Invalid or unmatched placeholders are kept
/// literally instead of panicking.
#[must_use]
pub fn substitute(template: &str, args: &[&dyn fmt::Display]) -> String {
    let chars: Vec<char> = template.chars().collect();
    let mut output = String::with_capacity(template.len());
    let mut index = 0_usize;
    let mut next_sequential = 0_usize;

    while index < chars.len() {
        if chars[index] != '%' {
            output.push(chars[index]);
            index += 1;
            continue;
        }
        if chars.get(index + 1) == Some(&'%') {
            output.push('%');
            index += 2;
            continue;
        }
        let Some((end, placeholder)) = parse_placeholder(&chars, index) else {
            output.push('%');
            index += 1;
            continue;
        };
        let argument_index = placeholder.position.map_or_else(
            || {
                let sequential = next_sequential;
                next_sequential += 1;
                Some(sequential)
            },
            |position| position.checked_sub(1),
        );
        if let Some(argument) = argument_index.and_then(|position| args.get(position)) {
            output.push_str(&argument.to_string());
        } else {
            output.extend(&chars[index..=end]);
        }
        index = end + 1;
    }
    output
}

/// Parsed placeholder metadata.
struct Placeholder {
    /// Optional one-based positional argument index.
    position: Option<usize>,
}

/// Parses one placeholder starting at `start` and returns its end and metadata.
fn parse_placeholder(chars: &[char], start: usize) -> Option<(usize, Placeholder)> {
    let mut cursor = start + 1;
    let mut digits = String::new();
    while let Some(character) = chars.get(cursor)
        && character.is_ascii_digit()
    {
        digits.push(*character);
        cursor += 1;
    }
    let position = if chars.get(cursor) == Some(&'$') && !digits.is_empty() {
        cursor += 1;
        Some(digits.parse::<usize>().ok()?)
    } else if digits.is_empty() {
        None
    } else {
        return None;
    };
    if !matches!(chars.get(cursor), Some('s' | 'd')) {
        return None;
    }
    Some((cursor, Placeholder { position }))
}
