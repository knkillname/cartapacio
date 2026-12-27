/**
 * Parser/evaluator for gettext Plural-Forms expressions.
 * Supports the C-like operators used by shipped catalogs without eval.
 */

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string };

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < expression.length) {
    const char = expression[index]!;
    if (/\s/u.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9]/u.test(char)) {
      let end = index + 1;
      while (end < expression.length && /[0-9]/u.test(expression[end] ?? '')) end += 1;
      tokens.push({ kind: 'number', value: Number(expression.slice(index, end)) });
      index = end;
      continue;
    }
    if (/[A-Za-z_]/u.test(char)) {
      let end = index + 1;
      while (end < expression.length && /[A-Za-z0-9_]/u.test(expression[end] ?? '')) end += 1;
      tokens.push({ kind: 'ident', value: expression.slice(index, end) });
      index = end;
      continue;
    }
    const two = expression.slice(index, index + 2);
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) {
      tokens.push({ kind: 'op', value: two });
      index += 2;
      continue;
    }
    if ('+-*/%<>!?:()'.includes(char)) {
      tokens.push({ kind: 'op', value: char });
      index += 1;
      continue;
    }
    throw new Error(`Unsupported plural expression character: ${char}`);
  }
  return tokens;
}

class Parser {
  private position = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly n: number
  ) {}

  parse(): number {
    const value = this.ternary();
    if (this.position < this.tokens.length) throw new Error('Unexpected plural token');
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  private take(): Token {
    const token = this.tokens[this.position];
    if (!token) throw new Error('Unexpected end of plural expression');
    this.position += 1;
    return token;
  }

  private matchOp(value: string): boolean {
    const token = this.peek();
    if (token?.kind === 'op' && token.value === value) {
      this.position += 1;
      return true;
    }
    return false;
  }

  private ternary(): number {
    const condition = this.logicalOr();
    if (this.matchOp('?')) {
      const ifTrue = this.ternary();
      if (!this.matchOp(':')) throw new Error('Missing colon in plural ternary');
      const ifFalse = this.ternary();
      return condition !== 0 ? ifTrue : ifFalse;
    }
    return condition;
  }

  private logicalOr(): number {
    let left = this.logicalAnd();
    while (this.matchOp('||')) {
      const right = this.logicalAnd();
      left = left !== 0 || right !== 0 ? 1 : 0;
    }
    return left;
  }

  private logicalAnd(): number {
    let left = this.equality();
    while (this.matchOp('&&')) {
      const right = this.equality();
      left = left !== 0 && right !== 0 ? 1 : 0;
    }
    return left;
  }

  private equality(): number {
    let left = this.relational();
    for (;;) {
      if (this.matchOp('==')) left = left === this.relational() ? 1 : 0;
      else if (this.matchOp('!=')) left = left !== this.relational() ? 1 : 0;
      else return left;
    }
  }

  private relational(): number {
    let left = this.additive();
    for (;;) {
      if (this.matchOp('<')) left = left < this.additive() ? 1 : 0;
      else if (this.matchOp('<=')) left = left <= this.additive() ? 1 : 0;
      else if (this.matchOp('>')) left = left > this.additive() ? 1 : 0;
      else if (this.matchOp('>=')) left = left >= this.additive() ? 1 : 0;
      else return left;
    }
  }

  private additive(): number {
    let left = this.multiplicative();
    for (;;) {
      if (this.matchOp('+')) left += this.multiplicative();
      else if (this.matchOp('-')) left -= this.multiplicative();
      else return left;
    }
  }

  private multiplicative(): number {
    let left = this.unary();
    for (;;) {
      if (this.matchOp('*')) left *= this.unary();
      else if (this.matchOp('/')) {
        const right = this.unary();
        left = right === 0 ? 0 : Math.trunc(left / right);
      } else if (this.matchOp('%')) {
        const right = this.unary();
        left = right === 0 ? 0 : left % right;
      } else return left;
    }
  }

  private unary(): number {
    if (this.matchOp('!')) return this.unary() === 0 ? 1 : 0;
    if (this.matchOp('-')) return -this.unary();
    return this.primary();
  }

  private primary(): number {
    const token = this.take();
    if (token.kind === 'number') return token.value;
    if (token.kind === 'ident') {
      if (token.value === 'n') return this.n;
      throw new Error(`Unknown plural variable: ${token.value}`);
    }
    if (token.kind === 'op' && token.value === '(') {
      const value = this.ternary();
      if (!this.matchOp(')')) throw new Error('Missing closing parenthesis');
      return value;
    }
    throw new Error('Unexpected plural token');
  }
}

/** Plural rule parsed from a gettext `Plural-Forms` header. */
export interface PluralRule {
  nplurals: number;
  expression: string;
  select(n: number): number;
}

/** Parse a `Plural-Forms` header value such as `nplurals=2; plural=(n != 1);`. */
export function parsePluralForms(header: string): PluralRule | null {
  const nplurals = /nplurals\s*=\s*(\d+)/u.exec(header);
  const plural = /plural\s*=\s*(.+?);?\s*$/u.exec(header);
  if (!nplurals || !plural) return null;
  const count = Number(nplurals[1]);
  const expression = (plural[1] ?? '').trim();
  if (!Number.isInteger(count) || count < 1 || expression === '') return null;
  try {
    // Validate at parse time with a sample n.
    new Parser(tokenize(expression), 0).parse();
  } catch {
    return null;
  }
  return {
    nplurals: count,
    expression,
    select(n: number): number {
      try {
        const index = new Parser(tokenize(expression), n).parse();
        return Number.isInteger(index) && index >= 0 && index < count ? index : 0;
      } catch {
        return 0;
      }
    }
  };
}
