//! Language definitions, aliases, and keyword tables for syntax highlighting.
//!
//! Each specification describes comments, string delimiters, keyword and type
//! sets, and call/macro detection for one language family. Tables are static
//! and shared by the single-pass tokenizer in the parent module.

/// String delimiter behavior for one language.
#[derive(Debug, Clone, Copy)]
pub(super) struct StringSpec {
    /// Opening delimiter.
    pub(super) open: &'static str,
    /// Closing delimiter.
    pub(super) close: &'static str,
    /// Whether backslash escapes the next character.
    pub(super) escape: bool,
    /// Whether the delimiter may span line breaks.
    pub(super) multiline: bool,
}

/// Tokenization configuration for one language family.
#[derive(Debug, Clone, Copy)]
pub(super) struct LanguageSpec {
    /// Line comment prefixes.
    pub(super) line_comments: &'static [&'static str],
    /// Optional block comment delimiters.
    pub(super) block_comment: Option<(&'static str, &'static str)>,
    /// String and character literal delimiters, longest first.
    pub(super) strings: &'static [StringSpec],
    /// Reserved words highlighted as keywords.
    pub(super) keywords: &'static [&'static str],
    /// Built-in type names highlighted as types.
    pub(super) types: &'static [&'static str],
    /// Whether keywords are matched case-insensitively.
    pub(super) case_insensitive_keywords: bool,
    /// Whether identifiers followed by `(` are function references.
    pub(super) functions: bool,
    /// Whether identifiers followed by `!` are macro references.
    pub(super) bang_functions: bool,
}

const DOUBLE_QUOTE: StringSpec = StringSpec {
    open: "\"",
    close: "\"",
    escape: true,
    multiline: false,
};
const DOUBLE_QUOTE_MULTILINE: StringSpec = StringSpec {
    open: "\"",
    close: "\"",
    escape: true,
    multiline: true,
};
const SINGLE_QUOTE: StringSpec = StringSpec {
    open: "'",
    close: "'",
    escape: true,
    multiline: false,
};
const SHELL_SINGLE_QUOTE: StringSpec = StringSpec {
    open: "'",
    close: "'",
    escape: false,
    multiline: true,
};
const BACKTICK_MULTILINE: StringSpec = StringSpec {
    open: "`",
    close: "`",
    escape: true,
    multiline: true,
};
const PYTHON_TRIPLE_DOUBLE: StringSpec = StringSpec {
    open: "\"\"\"",
    close: "\"\"\"",
    escape: true,
    multiline: true,
};
const PYTHON_TRIPLE_SINGLE: StringSpec = StringSpec {
    open: "'''",
    close: "'''",
    escape: true,
    multiline: true,
};
const KOTLIN_TRIPLE_DOUBLE: StringSpec = StringSpec {
    open: "\"\"\"",
    close: "\"\"\"",
    escape: false,
    multiline: true,
};

const RUST_KEYWORDS: &[&str] = &[
    "as",
    "async",
    "await",
    "break",
    "const",
    "continue",
    "crate",
    "dyn",
    "else",
    "enum",
    "extern",
    "false",
    "fn",
    "for",
    "if",
    "impl",
    "in",
    "let",
    "loop",
    "match",
    "mod",
    "move",
    "mut",
    "pub",
    "ref",
    "return",
    "self",
    "Self",
    "static",
    "struct",
    "super",
    "trait",
    "true",
    "type",
    "unsafe",
    "use",
    "where",
    "while",
    "macro_rules",
];
const RUST_TYPES: &[&str] = &[
    "bool", "char", "f32", "f64", "i8", "i16", "i32", "i64", "i128", "isize", "str", "u8", "u16",
    "u32", "u64", "u128", "usize", "String", "Vec", "Option", "Result", "Box", "Rc", "Arc",
    "HashMap", "HashSet", "BTreeMap", "BTreeSet", "Path", "PathBuf",
];
const PYTHON_KEYWORDS: &[&str] = &[
    "False", "None", "True", "and", "as", "assert", "async", "await", "break", "case", "class",
    "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if",
    "import", "in", "is", "lambda", "match", "nonlocal", "not", "or", "pass", "raise", "return",
    "try", "while", "with", "yield",
];
const PYTHON_TYPES: &[&str] = &[
    "Any",
    "bool",
    "bytes",
    "dict",
    "float",
    "frozenset",
    "int",
    "list",
    "object",
    "set",
    "str",
    "tuple",
    "type",
];
const JAVASCRIPT_KEYWORDS: &[&str] = &[
    "abstract",
    "as",
    "async",
    "await",
    "break",
    "case",
    "catch",
    "class",
    "const",
    "continue",
    "debugger",
    "declare",
    "default",
    "delete",
    "do",
    "else",
    "enum",
    "export",
    "extends",
    "false",
    "finally",
    "for",
    "from",
    "function",
    "get",
    "if",
    "implements",
    "import",
    "in",
    "instanceof",
    "interface",
    "let",
    "namespace",
    "new",
    "null",
    "of",
    "private",
    "protected",
    "public",
    "readonly",
    "return",
    "set",
    "static",
    "super",
    "switch",
    "this",
    "throw",
    "true",
    "try",
    "type",
    "typeof",
    "undefined",
    "var",
    "void",
    "while",
    "with",
    "yield",
];
const JAVASCRIPT_TYPES: &[&str] = &[
    "any", "bigint", "boolean", "never", "number", "object", "string", "symbol", "unknown",
    "Array", "Map", "Promise", "Record", "Set",
];
const JSON_KEYWORDS: &[&str] = &["false", "null", "true"];
const YAML_KEYWORDS: &[&str] = &["false", "null", "off", "on", "true", "yes", "no"];
const TOML_KEYWORDS: &[&str] = &["false", "true"];
const SHELL_KEYWORDS: &[&str] = &[
    "alias", "case", "coproc", "do", "done", "elif", "else", "esac", "export", "fi", "for",
    "function", "if", "in", "local", "readonly", "return", "select", "set", "then", "time",
    "unset", "until", "while",
];
const C_KEYWORDS: &[&str] = &[
    "auto",
    "break",
    "case",
    "class",
    "const",
    "constexpr",
    "continue",
    "default",
    "delete",
    "do",
    "else",
    "enum",
    "explicit",
    "extern",
    "false",
    "for",
    "friend",
    "goto",
    "if",
    "inline",
    "namespace",
    "new",
    "nullptr",
    "operator",
    "private",
    "protected",
    "public",
    "register",
    "return",
    "sizeof",
    "static",
    "struct",
    "switch",
    "template",
    "this",
    "throw",
    "true",
    "try",
    "typedef",
    "typename",
    "union",
    "using",
    "virtual",
    "volatile",
    "while",
];
const C_TYPES: &[&str] = &[
    "bool", "char", "double", "float", "int", "long", "short", "signed", "size_t", "ssize_t",
    "uint8_t", "uint16_t", "uint32_t", "uint64_t", "int8_t", "int16_t", "int32_t", "int64_t",
    "unsigned", "void", "wchar_t", "string", "vector", "map", "set",
];
const JAVA_KEYWORDS: &[&str] = &[
    "abstract",
    "assert",
    "boolean",
    "break",
    "case",
    "catch",
    "class",
    "const",
    "continue",
    "default",
    "do",
    "else",
    "enum",
    "extends",
    "false",
    "final",
    "finally",
    "for",
    "fun",
    "if",
    "implements",
    "import",
    "in",
    "instanceof",
    "interface",
    "internal",
    "is",
    "new",
    "null",
    "object",
    "package",
    "private",
    "protected",
    "public",
    "return",
    "sealed",
    "static",
    "super",
    "switch",
    "this",
    "throw",
    "throws",
    "true",
    "try",
    "val",
    "var",
    "when",
    "while",
];
const JAVA_TYPES: &[&str] = &[
    "Any", "Boolean", "Byte", "Char", "Double", "Float", "Int", "Integer", "List", "Long", "Map",
    "Object", "Set", "Short", "String", "Unit", "boolean", "byte", "char", "double", "float",
    "int", "long", "short", "void",
];
const GO_KEYWORDS: &[&str] = &[
    "break",
    "case",
    "chan",
    "const",
    "continue",
    "default",
    "defer",
    "else",
    "fallthrough",
    "for",
    "func",
    "go",
    "goto",
    "if",
    "import",
    "interface",
    "map",
    "package",
    "range",
    "return",
    "select",
    "struct",
    "switch",
    "type",
    "var",
    "true",
    "false",
    "nil",
];
const GO_TYPES: &[&str] = &[
    "bool",
    "byte",
    "complex64",
    "complex128",
    "error",
    "float32",
    "float64",
    "int",
    "int8",
    "int16",
    "int32",
    "int64",
    "rune",
    "string",
    "uint",
    "uint8",
    "uint16",
    "uint32",
    "uint64",
    "uintptr",
    "any",
];
const SQL_KEYWORDS: &[&str] = &[
    "all",
    "alter",
    "and",
    "as",
    "asc",
    "between",
    "by",
    "case",
    "create",
    "cross",
    "delete",
    "desc",
    "distinct",
    "drop",
    "else",
    "end",
    "exists",
    "from",
    "full",
    "group",
    "having",
    "in",
    "index",
    "inner",
    "insert",
    "into",
    "is",
    "join",
    "left",
    "like",
    "limit",
    "not",
    "null",
    "on",
    "or",
    "order",
    "outer",
    "primary",
    "references",
    "right",
    "select",
    "set",
    "table",
    "then",
    "union",
    "unique",
    "update",
    "values",
    "view",
    "when",
    "where",
];
const SQL_TYPES: &[&str] = &[
    "bigint",
    "blob",
    "boolean",
    "char",
    "date",
    "datetime",
    "decimal",
    "float",
    "int",
    "integer",
    "json",
    "numeric",
    "real",
    "smallint",
    "text",
    "time",
    "timestamp",
    "varchar",
];
const RUBY_KEYWORDS: &[&str] = &[
    "and", "begin", "break", "case", "class", "def", "defined?", "do", "else", "elsif", "end",
    "ensure", "false", "for", "if", "in", "module", "next", "nil", "not", "or", "redo", "rescue",
    "retry", "return", "self", "super", "then", "true", "undef", "unless", "until", "when",
    "while", "yield",
];
const RUBY_TYPES: &[&str] = &[
    "Array", "Hash", "Integer", "Float", "String", "Symbol", "Range", "Regexp", "Proc",
];

/// Resolves a fence info string to a supported language specification.
pub(super) fn spec_for(language: &str) -> Option<LanguageSpec> {
    let alias = language
        .split_whitespace()
        .next()?
        .trim_start_matches('.')
        .to_ascii_lowercase();
    match alias.as_str() {
        "rust" | "rs" => Some(rust_spec()),
        "python" | "py" | "python3" => Some(python_spec()),
        "javascript" | "js" | "jsx" | "typescript" | "ts" | "tsx" => Some(javascript_spec()),
        "json" | "jsonc" => Some(json_spec(alias == "jsonc")),
        "yaml" | "yml" => Some(yaml_spec()),
        "toml" => Some(toml_spec()),
        "bash" | "sh" | "shell" | "zsh" => Some(shell_spec()),
        "c" | "h" | "cpp" | "c++" | "cc" | "cxx" | "hpp" | "csharp" | "cs" => Some(c_family_spec()),
        "java" | "kotlin" | "kt" => Some(jvm_spec()),
        "go" | "golang" => Some(go_spec()),
        "sql" => Some(sql_spec()),
        "ruby" | "rb" => Some(ruby_spec()),
        _ => None,
    }
}

/// Returns the Rust language tokenization specification.
const fn rust_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["//"],
        block_comment: Some(("/*", "*/")),
        strings: &[DOUBLE_QUOTE_MULTILINE, SINGLE_QUOTE],
        keywords: RUST_KEYWORDS,
        types: RUST_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: true,
    }
}

/// Returns the Python language tokenization specification.
const fn python_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["#"],
        block_comment: None,
        strings: &[
            PYTHON_TRIPLE_DOUBLE,
            PYTHON_TRIPLE_SINGLE,
            DOUBLE_QUOTE,
            SINGLE_QUOTE,
        ],
        keywords: PYTHON_KEYWORDS,
        types: PYTHON_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the JavaScript and TypeScript tokenization specification.
const fn javascript_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["//"],
        block_comment: Some(("/*", "*/")),
        strings: &[DOUBLE_QUOTE, SINGLE_QUOTE, BACKTICK_MULTILINE],
        keywords: JAVASCRIPT_KEYWORDS,
        types: JAVASCRIPT_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the JSON or JSON-with-comments tokenization specification.
const fn json_spec(allow_comments: bool) -> LanguageSpec {
    LanguageSpec {
        line_comments: if allow_comments { &["//"] } else { &[] },
        block_comment: if allow_comments {
            Some(("/*", "*/"))
        } else {
            None
        },
        strings: &[DOUBLE_QUOTE],
        keywords: JSON_KEYWORDS,
        types: &[],
        case_insensitive_keywords: false,
        functions: false,
        bang_functions: false,
    }
}

/// Returns the YAML tokenization specification.
const fn yaml_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["#"],
        block_comment: None,
        strings: &[DOUBLE_QUOTE, SINGLE_QUOTE],
        keywords: YAML_KEYWORDS,
        types: &[],
        case_insensitive_keywords: false,
        functions: false,
        bang_functions: false,
    }
}

/// Returns the TOML tokenization specification.
const fn toml_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["#"],
        block_comment: None,
        strings: &[
            PYTHON_TRIPLE_DOUBLE,
            PYTHON_TRIPLE_SINGLE,
            DOUBLE_QUOTE,
            SINGLE_QUOTE,
        ],
        keywords: TOML_KEYWORDS,
        types: &[],
        case_insensitive_keywords: false,
        functions: false,
        bang_functions: false,
    }
}

/// Returns the shell tokenization specification.
const fn shell_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["#"],
        block_comment: None,
        strings: &[
            SHELL_SINGLE_QUOTE,
            DOUBLE_QUOTE_MULTILINE,
            BACKTICK_MULTILINE,
        ],
        keywords: SHELL_KEYWORDS,
        types: &[],
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the C-family tokenization specification.
const fn c_family_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["//"],
        block_comment: Some(("/*", "*/")),
        strings: &[DOUBLE_QUOTE, SINGLE_QUOTE],
        keywords: C_KEYWORDS,
        types: C_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the Java and Kotlin tokenization specification.
const fn jvm_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["//"],
        block_comment: Some(("/*", "*/")),
        strings: &[KOTLIN_TRIPLE_DOUBLE, DOUBLE_QUOTE, SINGLE_QUOTE],
        keywords: JAVA_KEYWORDS,
        types: JAVA_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the Go tokenization specification.
const fn go_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["//"],
        block_comment: Some(("/*", "*/")),
        strings: &[DOUBLE_QUOTE, BACKTICK_MULTILINE, SINGLE_QUOTE],
        keywords: GO_KEYWORDS,
        types: GO_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the SQL tokenization specification.
const fn sql_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["--"],
        block_comment: Some(("/*", "*/")),
        strings: &[SINGLE_QUOTE],
        keywords: SQL_KEYWORDS,
        types: SQL_TYPES,
        case_insensitive_keywords: true,
        functions: true,
        bang_functions: false,
    }
}

/// Returns the Ruby tokenization specification.
const fn ruby_spec() -> LanguageSpec {
    LanguageSpec {
        line_comments: &["#"],
        block_comment: None,
        strings: &[DOUBLE_QUOTE, SINGLE_QUOTE],
        keywords: RUBY_KEYWORDS,
        types: RUBY_TYPES,
        case_insensitive_keywords: false,
        functions: true,
        bang_functions: false,
    }
}
