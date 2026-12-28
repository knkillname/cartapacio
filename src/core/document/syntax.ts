/**
 * Lightweight language-aware syntax tokenization for fenced code blocks.
 *
 * Tokens are sparse semantic spans; concatenating them with plain gaps yields
 * the exact source text. Unknown languages or aliases return no tokens.
 */

/** Semantic syntax roles shared by Read and Edit views. */
export type SyntaxRole = 'keyword' | 'type' | 'function' | 'string' | 'number' | 'comment';

/** One highlighted span in code-block source text. */
export interface SyntaxToken {
  /** Documented `from` property value. */
  from: number;
  /** Documented `to` property value. */
  to: number;
  /** Documented `role` property value. */
  role: SyntaxRole;
}

/** Documented `LanguageFamily` type alias. */
type LanguageFamily =
  'rust' | 'javascript' | 'json' | 'yaml' | 'toml' | 'shell' | 'c' | 'jvm' | 'go' | 'sql' | 'ruby';

const ALIASES: Record<string, LanguageFamily> = {
  rust: 'rust',
  rs: 'rust',
  javascript: 'javascript',
  js: 'javascript',
  jsx: 'javascript',
  typescript: 'javascript',
  ts: 'javascript',
  tsx: 'javascript',
  json: 'json',
  jsonc: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  bash: 'shell',
  sh: 'shell',
  shell: 'shell',
  zsh: 'shell',
  c: 'c',
  h: 'c',
  cpp: 'c',
  'c++': 'c',
  cc: 'c',
  cxx: 'c',
  hpp: 'c',
  csharp: 'c',
  cs: 'c',
  java: 'jvm',
  kotlin: 'jvm',
  kt: 'jvm',
  go: 'go',
  golang: 'go',
  sql: 'sql',
  ruby: 'ruby',
  rb: 'ruby'
};

const KEYWORDS: Record<LanguageFamily, Set<string>> = {
  rust: new Set([
    'fn',
    'let',
    'mut',
    'pub',
    'use',
    'mod',
    'struct',
    'enum',
    'impl',
    'trait',
    'for',
    'while',
    'loop',
    'if',
    'else',
    'match',
    'return',
    'async',
    'await',
    'move',
    'const',
    'static',
    'type',
    'where',
    'crate',
    'self',
    'super',
    'as',
    'in',
    'ref'
  ]),
  javascript: new Set([
    'const',
    'let',
    'var',
    'function',
    'return',
    'if',
    'else',
    'for',
    'while',
    'class',
    'new',
    'import',
    'export',
    'from',
    'async',
    'await',
    'interface',
    'type',
    'extends',
    'implements',
    'function',
    'typeof',
    'instanceof',
    'switch',
    'case',
    'break',
    'continue',
    'throws',
    'try',
    'catch'
  ]),
  json: new Set(['true', 'false', 'null']),
  yaml: new Set(['true', 'false', 'null']),
  toml: new Set(['true', 'false']),
  shell: new Set([
    'if',
    'then',
    'else',
    'fi',
    'for',
    'in',
    'do',
    'done',
    'while',
    'case',
    'esac',
    'function',
    'return',
    'export',
    'local',
    'readonly'
  ]),
  c: new Set([
    'if',
    'else',
    'for',
    'while',
    'return',
    'struct',
    'class',
    'public',
    'private',
    'protected',
    'static',
    'const',
    'void',
    'int',
    'char',
    'bool',
    'auto',
    'namespace',
    'using',
    'template',
    'typename',
    'new',
    'delete',
    'switch',
    'case',
    'break',
    'continue'
  ]),
  jvm: new Set([
    'class',
    'interface',
    'public',
    'private',
    'protected',
    'static',
    'final',
    'void',
    'int',
    'boolean',
    'return',
    'if',
    'else',
    'for',
    'while',
    'new',
    'package',
    'import',
    'extends',
    'implements',
    'fun',
    'val',
    'var',
    'when',
    'object',
    'data'
  ]),
  go: new Set([
    'package',
    'import',
    'func',
    'var',
    'const',
    'type',
    'struct',
    'interface',
    'return',
    'if',
    'else',
    'for',
    'range',
    'go',
    'defer',
    'select',
    'switch',
    'case',
    'chan',
    'map'
  ]),
  sql: new Set([
    'SELECT',
    'FROM',
    'WHERE',
    'JOIN',
    'LEFT',
    'RIGHT',
    'INNER',
    'ON',
    'INSERT',
    'INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE',
    'CREATE',
    'TABLE',
    'ALTER',
    'DROP',
    'AND',
    'OR',
    'ORDER',
    'BY',
    'GROUP',
    'LIMIT',
    'AS',
    'NULL',
    'NOT',
    'PRIMARY',
    'KEY'
  ]),
  ruby: new Set([
    'def',
    'end',
    'class',
    'module',
    'if',
    'elsif',
    'else',
    'unless',
    'while',
    'do',
    'return',
    'yield',
    'require',
    'include',
    'attr_accessor',
    'true',
    'false',
    'nil'
  ])
};

const TYPES: Record<LanguageFamily, Set<string>> = {
  rust: new Set([
    'String',
    'str',
    'Vec',
    'Option',
    'Result',
    'usize',
    'i32',
    'u32',
    'u64',
    'bool',
    'char'
  ]),
  javascript: new Set([
    'string',
    'number',
    'boolean',
    'void',
    'unknown',
    'never',
    'Record',
    'Promise',
    'Array',
    'Map',
    'Set'
  ]),
  json: new Set(),
  yaml: new Set(),
  toml: new Set(),
  shell: new Set(),
  c: new Set(['string', 'bool', 'size_t', 'uint8_t', 'int32_t', 'double', 'float']),
  jvm: new Set(['String', 'Integer', 'Boolean', 'List', 'Map', 'Unit']),
  go: new Set(['string', 'int', 'int64', 'bool', 'error', 'byte', 'rune']),
  sql: new Set(['INTEGER', 'TEXT', 'BOOLEAN', 'TIMESTAMP', 'REAL']),
  ruby: new Set(['String', 'Integer', 'Array', 'Hash', 'Symbol'])
};

/** Resolve a language info string to a supported family, if known. */
export function languageFamily(alias: string): LanguageFamily | null {
  return ALIASES[alias.trim().toLowerCase()] ?? null;
}

/** Return whether an alias is supported for syntax highlighting. */
export function isSupportedLanguage(alias: string): boolean {
  return languageFamily(alias) !== null;
}

/** Return a simple language-aware token stream over exact source text. */
export function highlightCode(code: string, alias: string | null): SyntaxToken[] {
  const family = alias ? languageFamily(alias) : null;
  if (!family) return [];
  const tokens: SyntaxToken[] = [];
  const keywords = KEYWORDS[family];
  const types = TYPES[family];
  const pattern =
    /\/\/[^\n]*|#[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b/gu;
  for (const match of code.matchAll(pattern)) {
    const text = match[0];
    const from = match.index ?? 0;
    const to = from + text.length;
    let role: SyntaxRole | null = null;
    const next = code.slice(to).match(/^\s*\(/u);
    if (
      text.startsWith('//') ||
      (text.startsWith('#') && family !== 'c' && family !== 'ruby') ||
      text.startsWith('--') ||
      text.startsWith('/*')
    ) {
      role = 'comment';
    } else if (text.startsWith('"') || text.startsWith("'") || text.startsWith('`')) {
      role = 'string';
    } else if (/^\d/u.test(text)) {
      role = 'number';
    } else if (keywords.has(text)) {
      role = 'keyword';
    } else if (types.has(text)) {
      role = 'type';
    } else if (next) {
      role = 'function';
    }
    if (role) tokens.push({ from, to, role });
  }
  return tokens.sort((a, b) => a.from - b.from);
}

/** Apply tokens around plain text into exact, lossless segments. */
export function applySyntaxTokens(
  code: string,
  tokens: SyntaxToken[]
): {
  /** Documented `text` property value. */
  text: string;
  /** Documented `role` property value. */
  role: SyntaxRole | null;
}[] {
  const segments: {
    /** Documented `text` property value. */
    text: string;
    /** Documented `role` property value. */
    role: SyntaxRole | null;
  }[] = [];
  let cursor = 0;
  for (const token of tokens) {
    if (token.from > cursor) segments.push({ text: code.slice(cursor, token.from), role: null });
    segments.push({ text: code.slice(token.from, token.to), role: token.role });
    cursor = token.to;
  }
  if (cursor < code.length) segments.push({ text: code.slice(cursor), role: null });
  return segments;
}
