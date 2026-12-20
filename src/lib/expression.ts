export type ExpressionScope = Record<string, number>;
export type ExpressionEvaluator = (scope?: ExpressionScope) => number;

type Token =
  | { type: "number"; value: number }
  | { type: "identifier"; value: string }
  | { type: "operator"; value: string }
  | { type: "paren"; value: "(" | ")" };

type NodeEvaluator = (scope: ExpressionScope) => number;

const FUNCTIONS: Record<string, (value: number) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(index));
      if (!match) throw new Error("表达式中的数字格式不正确");
      tokens.push({ type: "number", value: Number(match[0]) });
      index += match[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(char)) {
      const match = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(source.slice(index));
      if (!match) throw new Error("表达式中的标识符格式不正确");
      tokens.push({ type: "identifier", value: match[0] });
      index += match[0].length;
      continue;
    }
    if ("+-*/^".includes(char)) {
      tokens.push({ type: "operator", value: char });
      index += 1;
      continue;
    }
    if (char === "(" || char === ")") {
      tokens.push({ type: "paren", value: char });
      index += 1;
      continue;
    }
    throw new Error(`不支持的字符：${char}`);
  }
  return tokens;
}

class Parser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): NodeEvaluator {
    if (this.tokens.length === 0) throw new Error("请输入表达式");
    const node = this.parseAdditive();
    if (this.index < this.tokens.length) throw new Error("表达式包含多余内容");
    return node;
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private consume(): Token {
    const token = this.tokens[this.index];
    if (!token) throw new Error("表达式不完整");
    this.index += 1;
    return token;
  }

  private matchOperator(operators: string): string | null {
    const token = this.peek();
    if (token?.type === "operator" && operators.includes(token.value)) {
      this.index += 1;
      return token.value;
    }
    return null;
  }

  private parseAdditive(): NodeEvaluator {
    let left = this.parseMultiplicative();
    let operator = this.matchOperator("+-");
    while (operator) {
      const right = this.parseMultiplicative();
      const previous = left;
      left = operator === "+"
        ? (scope) => previous(scope) + right(scope)
        : (scope) => previous(scope) - right(scope);
      operator = this.matchOperator("+-");
    }
    return left;
  }

  private startsFactor(): boolean {
    const token = this.peek();
    if (!token) return false;
    if (token.type === "number") return true;
    if (token.type === "identifier") return true;
    return token.type === "paren" && token.value === "(";
  }

  private parseMultiplicative(): NodeEvaluator {
    let left = this.parseUnary();
    for (;;) {
      const operator = this.matchOperator("*/");
      if (operator) {
        const right = this.parseUnary();
        const previous = left;
        left = operator === "*"
          ? (scope) => previous(scope) * right(scope)
          : (scope) => previous(scope) / right(scope);
        continue;
      }
      if (this.startsFactor()) {
        const right = this.parseUnary();
        const previous = left;
        left = (scope) => previous(scope) * right(scope);
        continue;
      }
      return left;
    }
  }

  private parseUnary(): NodeEvaluator {
    const operator = this.matchOperator("+-");
    if (operator === "-") {
      const operand = this.parseUnary();
      return (scope) => -operand(scope);
    }
    if (operator === "+") return this.parseUnary();
    return this.parsePower();
  }

  private parsePower(): NodeEvaluator {
    const base = this.parsePrimary();
    if (this.matchOperator("^")) {
      const exponent = this.parseUnary();
      return (scope) => base(scope) ** exponent(scope);
    }
    return base;
  }

  private parsePrimary(): NodeEvaluator {
    const token = this.consume();
    if (token.type === "number") {
      const value = token.value;
      return () => value;
    }
    if (token.type === "identifier") {
      const name = token.value.toLowerCase();
      const next = this.peek();
      if (next?.type === "paren" && next.value === "(") {
        const fn = FUNCTIONS[name];
        if (!fn) throw new Error(`不支持的函数：${token.value}`);
        this.consume();
        const argument = this.parseAdditive();
        const closing = this.consume();
        if (closing.type !== "paren" || closing.value !== ")") throw new Error("缺少右括号");
        return (scope) => fn(argument(scope));
      }
      if (name in CONSTANTS) {
        const value = CONSTANTS[name];
        return () => value;
      }
      const originalName = token.value;
      return (scope) => {
        const value = scope[originalName];
        if (value === undefined) throw new Error(`未知变量：${originalName}`);
        return value;
      };
    }
    if (token.type === "paren" && token.value === "(") {
      const node = this.parseAdditive();
      const closing = this.consume();
      if (closing.type !== "paren" || closing.value !== ")") throw new Error("缺少右括号");
      return node;
    }
    throw new Error("表达式格式不正确");
  }
}

export function compileExpression(source: string): ExpressionEvaluator {
  const tokens = tokenize(source);
  const node = new Parser(tokens).parse();
  return (scope = {}) => {
    const result = node(scope);
    if (!Number.isFinite(result)) return result;
    return result;
  };
}

export function evaluateConstant(source: string): number {
  const value = compileExpression(source)();
  if (!Number.isFinite(value)) throw new Error("表达式结果不是有效数值");
  return value;
}

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}
