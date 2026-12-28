/**
 * Parser/evaluator for gettext Plural-Forms expressions.
 * Supports the C-like operators used by shipped catalogs without eval.
 */

type Token =
  | {
      /** Documented `kind` property value. */
      kind: 'number';
      /** Documented `value` property value. */
      value: number;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'ident';
      /** Documented `value` property value. */
      value: string;
    }
  | {
      /** Documented `kind` property value. */
      kind: 'op';
      /** Documented `value` property value. */
      value: string;
    };

/** Documented `tokenize`. */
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

/** Documented `Parser`. */
class Parser {
  /** Documented `position` property value. */
  private position = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly n: number
  ) {}

  /** Documented `parse` operation. */
  parse(): number {
    const value = this.ternary();
    if (this.position < this.tokens.length) throw new Error('Unexpected plural token');
    return value;
  }

  /** Documented `peek` operation. */
  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  /** Documented `take` operation. */
  private take(): Token {
    const token = this.tokens[this.position];
    if (!token) throw new Error('Unexpected end of plural expression');
    this.position += 1;
    return token;
  }

  /** Documented `matchOp` operation. */
  private matchOp(value: string): boolean {
    const token = this.peek();
    if (token?.kind === 'op' && token.value === value) {
      this.position += 1;
      return true;
    }
    return false;
  }

  /** Documented `ternary` operation. */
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

  /** Documented `logicalOr` operation. */
  private logicalOr(): number {
    let left = this.logicalAnd();
    while (this.matchOp('||')) {
      const right = this.logicalAnd();
      left = left !== 0 || right !== 0 ? 1 : 0;
    }
    return left;
  }

  /** Documented `logicalAnd` operation. */
  private logicalAnd(): number {
    let left = this.equality();
    while (this.matchOp('&&')) {
      const right = this.equality();
      left = left !== 0 && right !== 0 ? 1 : 0;
    }
    return left;
  }

  /** Documented `equality` operation. */
  private equality(): number {
    let left = this.relational();
    for (;;) {
      if (this.matchOp('==')) left = left === this.relational() ? 1 : 0;
      else if (this.matchOp('!=')) left = left !== this.relational() ? 1 : 0;
      else return left;
    }
  }

  /** Documented `relational` operation. */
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

  /** Documented `additive` operation. */
  private additive(): number {
    let left = this.multiplicative();
    for (;;) {
      if (this.matchOp('+')) left += this.multiplicative();
      else if (this.matchOp('-')) left -= this.multiplicative();
      else return left;
    }
  }

  /** Documented `multiplicative` operation. */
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

  /** Documented `unary` operation. */
  private unary(): number {
    if (this.matchOp('!')) return this.unary() === 0 ? 1 : 0;
    if (this.matchOp('-')) return -this.unary();
    return this.primary();
  }

  /** Documented `primary` operation. */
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
  /** Documented `nplurals` property value. */
  nplurals: number;
  /** Documented `expression` property value. */
  expression: string;
  /** Documented `select` operation. */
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
    /** Documented `select` operation. */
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
