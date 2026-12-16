//! Unit tests for syntax-role tokenization and byte-preserving spans.

use super::{SyntaxSpan, highlight};
use crate::theme::SyntaxRole;

fn text<'a>(code: &'a str, span: &SyntaxSpan) -> &'a str {
    &code[span.start..span.end]
}

fn role_of(code: &str, spans: &[SyntaxSpan], needle: &str) -> Vec<SyntaxRole> {
    spans
        .iter()
        .filter(|span| text(code, span) == needle)
        .map(|span| span.role)
        .collect()
}

#[test]
fn rust_identifies_keywords_types_functions_strings_numbers_and_comments() {
    let code = "fn main() {\n    let count: usize = 42; // note\n    println!(\"hi\");\n}";
    let spans = highlight(Some("rust"), code);
    assert_eq!(role_of(code, &spans, "fn"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(code, &spans, "main"), vec![SyntaxRole::Function]);
    assert_eq!(role_of(code, &spans, "let"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(code, &spans, "usize"), vec![SyntaxRole::Type]);
    assert_eq!(role_of(code, &spans, "42"), vec![SyntaxRole::Number]);
    assert_eq!(role_of(code, &spans, "\"hi\""), vec![SyntaxRole::String]);
    assert_eq!(role_of(code, &spans, "println"), vec![SyntaxRole::Function]);
    assert_eq!(role_of(code, &spans, "// note"), vec![SyntaxRole::Comment]);
    let mut rebuilt = String::new();
    let mut cursor = 0;
    for span in &spans {
        assert!(span.start >= cursor && span.end > span.start && span.end <= code.len());
        assert!(code.is_char_boundary(span.start) && code.is_char_boundary(span.end));
        rebuilt.push_str(&code[cursor..span.start]);
        rebuilt.push_str(text(code, span));
        cursor = span.end;
    }
    rebuilt.push_str(&code[cursor..]);
    assert_eq!(rebuilt, code);
}

#[test]
fn python_triple_quotes_comments_and_definitions_highlight() {
    let code = "def greet(name: str) -> None:\n    \"\"\"Hello\nworld\"\"\"\n    return 7 # done\n";
    let spans = highlight(Some("python"), code);
    assert_eq!(role_of(code, &spans, "def"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(code, &spans, "greet"), vec![SyntaxRole::Function]);
    assert_eq!(role_of(code, &spans, "str"), vec![SyntaxRole::Type]);
    assert_eq!(role_of(code, &spans, "None"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(code, &spans, "return"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(code, &spans, "7"), vec![SyntaxRole::Number]);
    assert_eq!(role_of(code, &spans, "# done"), vec![SyntaxRole::Comment]);
    assert!(spans.iter().any(|span| {
        span.role == SyntaxRole::String && code[span.start..span.end].contains("Hello\nworld")
    }));
}

#[test]
fn javascript_json_and_sql_tokens_highlight_as_expected() {
    let js = "const add = (a, b) => a + 1; // sum\nlet s = `multi\nline`; add(2);";
    let js_spans = highlight(Some("typescript"), js);
    assert_eq!(role_of(js, &js_spans, "const"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(js, &js_spans, "add"), vec![SyntaxRole::Function]);
    assert_eq!(role_of(js, &js_spans, "1"), vec![SyntaxRole::Number]);
    assert_eq!(role_of(js, &js_spans, "// sum"), vec![SyntaxRole::Comment]);
    assert!(
        js_spans.iter().any(|span| {
            span.role == SyntaxRole::String && code_contains(js, span, "multi\nline")
        })
    );

    let json = "{\"name\": \"Cartapacio\", \"count\": 3, \"ok\": true}";
    let json_spans = highlight(Some("json"), json);
    assert_eq!(
        role_of(json, &json_spans, "\"name\""),
        vec![SyntaxRole::String]
    );
    assert_eq!(role_of(json, &json_spans, "3"), vec![SyntaxRole::Number]);
    assert_eq!(
        role_of(json, &json_spans, "true"),
        vec![SyntaxRole::Keyword]
    );

    let sql = "SELECT id, name FROM notes WHERE active = true; -- rows";
    let sql_spans = highlight(Some("sql"), sql);
    assert_eq!(
        role_of(sql, &sql_spans, "SELECT"),
        vec![SyntaxRole::Keyword]
    );
    assert_eq!(role_of(sql, &sql_spans, "FROM"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(sql, &sql_spans, "id"), Vec::<SyntaxRole>::new());
    assert_eq!(
        role_of(sql, &sql_spans, "-- rows"),
        vec![SyntaxRole::Comment]
    );
}

fn code_contains(code: &str, span: &SyntaxSpan, needle: &str) -> bool {
    code[span.start..span.end].contains(needle)
}

#[test]
fn yaml_toml_shell_and_generic_languages_keep_bytes_intact() {
    for (language, code) in [
        (
            "yaml",
            "name: \"note\"\ncount: 12 # comment\nenabled: true\n",
        ),
        (
            "toml",
            "name = 'note'\ncount = 12 # comment\nenabled = true\n",
        ),
        ("bash", "if [ -f \"$file\" ]; then echo 'ok'; fi # check\n"),
        ("c", "int main(void) { return 0; /* done */ }\n"),
        ("java", "class Main { String name = \"x\"; }\n"),
        ("go", "func main() { value := 12 }\n"),
        ("ruby", "def greet(name)\n  puts \"hi\" # done\nend\n"),
    ] {
        let spans = highlight(Some(language), code);
        assert!(!spans.is_empty(), "{language} should produce tokens");
        let mut cursor = 0;
        for span in &spans {
            assert!(span.start >= cursor && span.end > span.start);
            assert!(span.end <= code.len());
            cursor = span.end;
        }
    }
}

#[test]
fn unknown_missing_empty_and_unicode_code_are_safe() {
    assert_eq!(highlight(None, "fn main() {}"), Vec::new());
    assert_eq!(highlight(Some(""), "fn main() {}"), Vec::new());
    assert_eq!(highlight(Some("unknown-lang"), "fn main() {}"), Vec::new());
    let code = "// café\nlet π = 3.14; // ✓\n";
    let spans = highlight(Some("rust"), code);
    assert_eq!(role_of(code, &spans, "let"), vec![SyntaxRole::Keyword]);
    assert_eq!(role_of(code, &spans, "3.14"), vec![SyntaxRole::Number]);
    for span in spans {
        assert!(code.is_char_boundary(span.start));
        assert!(code.is_char_boundary(span.end));
    }
    let unclosed = "/* still open\nfn main() { \"unterminated";
    let spans = highlight(Some("rust"), unclosed);
    assert!(spans.iter().any(|span| span.role == SyntaxRole::Comment));
    assert!(!spans.iter().any(|span| span.role == SyntaxRole::Function));
}

#[test]
fn aliases_and_info_string_suffixes_resolve_to_same_language() {
    let code = "fn main() {}";
    assert_eq!(highlight(Some("rust"), code), highlight(Some(" RS "), code));
    assert_eq!(
        highlight(Some("rust"), code),
        highlight(Some("rust title=example"), code)
    );
    assert_eq!(
        highlight(Some("python"), "def f(): pass"),
        highlight(Some(".py"), "def f(): pass")
    );
}
