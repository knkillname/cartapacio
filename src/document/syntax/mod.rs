//! Lightweight language-aware syntax tokenization for Read-view code blocks.
//!
//! The tokenizer stays UI-independent and dependency-free. It recognizes a
//! practical set of common languages and emits ordered, non-overlapping byte
//! spans for keywords, types, functions, strings, numbers, and comments. The
//! concatenation of all original bytes is always preserved; unknown languages
//! or language-less blocks produce no spans so they render as plain monospace
//! code. Highlighting is a presentation layer only and never changes note
//! bytes or the strict Markdown parse tree.

use crate::theme::SyntaxRole;

mod languages;
#[cfg(test)]
mod tests;

use languages::{LanguageSpec, StringSpec, spec_for};

/// One highlighted byte range inside a code block.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SyntaxSpan {
    /// Inclusive UTF-8 byte start offset in the source code.
    pub start: usize,
    /// Exclusive UTF-8 byte end offset in the source code.
    pub end: usize,
    /// Semantic token role for the range.
    pub role: SyntaxRole,
}

/// Tokenizes `code` using the language named by `language`.
///
/// Unsupported, missing, or empty language identifiers return an empty span
/// list. Every returned byte range is valid UTF-8, non-overlapping, and points
/// into `code`.
#[must_use]
pub fn highlight(language: Option<&str>, code: &str) -> Vec<SyntaxSpan> {
    let Some(spec) = language.and_then(spec_for) else {
        return Vec::new();
    };
    tokenize(code, &spec)
}

/// Walks the source once, emitting disjoint token spans in byte order.
fn tokenize(code: &str, spec: &LanguageSpec) -> Vec<SyntaxSpan> {
    let mut spans = Vec::new();
    let mut index = 0;
    while index < code.len() {
        let rest = &code[index..];
        let Some(character) = rest.chars().next() else {
            break;
        };
        if let Some(end) = consume_block_comment(code, index, spec.block_comment) {
            push_span(&mut spans, index, end, SyntaxRole::Comment);
            index = end;
            continue;
        }
        if spec
            .line_comments
            .iter()
            .any(|prefix| rest.starts_with(*prefix))
        {
            let end = rest
                .find('\n')
                .map_or(code.len(), |newline| index + newline);
            push_span(&mut spans, index, end, SyntaxRole::Comment);
            index = end;
            continue;
        }
        if let Some(end) = consume_string(code, index, spec.strings) {
            push_span(&mut spans, index, end, SyntaxRole::String);
            index = end;
            continue;
        }
        if character.is_ascii_digit() {
            let end = consume_number(code, index);
            push_span(&mut spans, index, end, SyntaxRole::Number);
            index = end;
            continue;
        }
        if character.is_alphabetic() || character == '_' {
            let start = index;
            index += character.len_utf8();
            while let Some(next) = code[index..].chars().next() {
                if next.is_alphanumeric() || next == '_' {
                    index += next.len_utf8();
                } else {
                    break;
                }
            }
            let word = &code[start..index];
            if is_keyword(spec, word) {
                push_span(&mut spans, start, index, SyntaxRole::Keyword);
            } else if spec.types.contains(&word) {
                push_span(&mut spans, start, index, SyntaxRole::Type);
            } else if is_function_name(code, index, spec) {
                push_span(&mut spans, start, index, SyntaxRole::Function);
            }
            continue;
        }
        index += character.len_utf8();
    }
    spans
}

/// Returns the end offset of a block comment at `index`, if one starts there.
fn consume_block_comment(
    code: &str,
    index: usize,
    delimiters: Option<(&'static str, &'static str)>,
) -> Option<usize> {
    let (open, close) = delimiters?;
    let rest = code.get(index..)?;
    if !rest.starts_with(open) {
        return None;
    }
    let body = index + open.len();
    Some(
        code[body..]
            .find(close)
            .map_or(code.len(), |offset| body + offset + close.len()),
    )
}

/// Returns the end offset of a string literal at `index`, if one starts there.
fn consume_string(code: &str, index: usize, strings: &[StringSpec]) -> Option<usize> {
    let spec = strings
        .iter()
        .find(|spec| code[index..].starts_with(spec.open))?;
    let mut cursor = index + spec.open.len();
    while cursor < code.len() {
        if code[cursor..].starts_with(spec.close) {
            return Some(cursor + spec.close.len());
        }
        let character = code[cursor..].chars().next()?;
        if !spec.multiline && matches!(character, '\n' | '\r') {
            return None;
        }
        if spec.escape && character == '\\' {
            cursor += character.len_utf8();
            if let Some(escaped) = code[cursor..].chars().next() {
                cursor += escaped.len_utf8();
            }
            continue;
        }
        cursor += character.len_utf8();
    }
    None
}

/// Consumes a decimal, hexadecimal, or scientific numeric literal.
fn consume_number(code: &str, start: usize) -> usize {
    let mut cursor = start;
    let mut previous = None;
    while let Some(character) = code[cursor..].chars().next() {
        let accepted = character.is_ascii_alphanumeric()
            || character == '_'
            || (character == '.'
                && !code[cursor + 1..].starts_with('.')
                && code[cursor + character.len_utf8()..]
                    .chars()
                    .next()
                    .is_some_and(|next| next.is_ascii_digit()))
            || (matches!(character, '+' | '-') && matches!(previous, Some('e' | 'E')));
        if !accepted {
            break;
        }
        previous = Some(character);
        cursor += character.len_utf8();
    }
    cursor
}

/// Reports whether `word` is a keyword for the language.
fn is_keyword(spec: &LanguageSpec, word: &str) -> bool {
    if spec.case_insensitive_keywords {
        spec.keywords
            .iter()
            .any(|keyword| keyword.eq_ignore_ascii_case(word))
    } else {
        spec.keywords.contains(&word)
    }
}

/// Reports whether the identifier ending at `end` is called or invoked as a macro.
fn is_function_name(code: &str, end: usize, spec: &LanguageSpec) -> bool {
    if !spec.functions && !spec.bang_functions {
        return false;
    }
    let mut cursor = end;
    while let Some(character) = code[cursor..].chars().next() {
        if character.is_whitespace() {
            cursor += character.len_utf8();
        } else {
            break;
        }
    }
    let next = code[cursor..].chars().next();
    (spec.functions && next == Some('('))
        || (spec.bang_functions && next == Some('!') && !code[cursor..].starts_with("!="))
}

/// Appends a non-empty token span clamped safely to the source bounds.
fn push_span(spans: &mut Vec<SyntaxSpan>, start: usize, end: usize, role: SyntaxRole) {
    if start < end {
        spans.push(SyntaxSpan { start, end, role });
    }
}
