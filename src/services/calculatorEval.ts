const OPERATOR_SET = new Set(['+', '-', '×', '÷', '*', '/']);

function normalizeExpr(expr: string): string {
  return expr
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-');
}

export function hasCalcOperator(expr: string): boolean {
  const clean = normalizeExpr(expr);
  if (!clean) return false;
  // Ignore a leading unary minus
  const body = clean.startsWith('-') ? clean.slice(1) : clean;
  return /[+\-*/]/.test(body);
}

export function appendCalcToken(current: string, token: string): string {
  const trimmed = current.trim();
  if (token === 'C' || token === 'AC') return '';
  if (token === '⌫') return trimmed.slice(0, -1);

  if (OPERATOR_SET.has(token)) {
    const symbol = token === '*' ? '×' : token === '/' ? '÷' : token;
    if (!trimmed) {
      return symbol === '-' ? '-' : '';
    }
    const last = trimmed[trimmed.length - 1];
    if (OPERATOR_SET.has(last)) {
      return `${trimmed.slice(0, -1)}${symbol}`;
    }
    if (last === '.') {
      return `${trimmed.slice(0, -1)}${symbol}`;
    }
    return `${trimmed}${symbol}`;
  }

  if (token === '.') {
    const lastOpIdx = Math.max(
      trimmed.lastIndexOf('+'),
      trimmed.lastIndexOf('-'),
      trimmed.lastIndexOf('×'),
      trimmed.lastIndexOf('÷'),
      trimmed.lastIndexOf('*'),
      trimmed.lastIndexOf('/'),
    );
    const segment = lastOpIdx >= 0 ? trimmed.slice(lastOpIdx + 1) : trimmed;
    if (segment.includes('.')) return trimmed;
    if (!segment) return `${trimmed}0.`;
    return `${trimmed}.`;
  }

  if (/^\d$/.test(token)) {
    if (trimmed === '0') return token;
    return `${trimmed}${token}`;
  }

  return trimmed;
}

/**
 * Safe, zero-eval arithmetic parser supporting +, -, ×/ *, ÷/ / with
 * standard operator precedence. Rounds final value to 2 decimal places.
 */
export function evaluateCalcExpression(raw: string): number | null {
  const clean = normalizeExpr(raw).replace(/[+\-*/]+$/, '');
  if (!clean) return null;

  // Tokenize numbers (with optional leading unary minus) and binary operators
  const tokens: Array<number | string> = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    const expectsNumber = tokens.length === 0 || typeof tokens[tokens.length - 1] === 'string';
    if (expectsNumber && (ch === '-' || ch === '+' || ch === '.' || (ch >= '0' && ch <= '9'))) {
      let numStr = '';
      if (ch === '-' || ch === '+') {
        numStr += ch;
        i += 1;
      }
      let sawDot = false;
      let sawDigit = false;
      while (i < clean.length) {
        const c = clean[i];
        if (c >= '0' && c <= '9') {
          numStr += c;
          sawDigit = true;
          i += 1;
        } else if (c === '.' && !sawDot) {
          numStr += c;
          sawDot = true;
          i += 1;
        } else {
          break;
        }
      }
      if (!sawDigit) return null;
      const num = Number(numStr);
      if (!Number.isFinite(num)) return null;
      tokens.push(num);
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push(ch);
      i += 1;
    } else {
      return null;
    }
  }

  if (tokens.length === 0 || typeof tokens[0] !== 'number') return null;

  // Pass 1: * and /
  const additive: Array<number | string> = [tokens[0]];
  for (let idx = 1; idx < tokens.length; idx += 2) {
    const op = tokens[idx];
    const rhs = tokens[idx + 1];
    if (typeof op !== 'string' || typeof rhs !== 'number') return null;
    if (op === '*' || op === '/') {
      const lhs = additive.pop();
      if (typeof lhs !== 'number') return null;
      if (op === '/' && rhs === 0) return null;
      const val = op === '*' ? lhs * rhs : lhs / rhs;
      if (!Number.isFinite(val)) return null;
      additive.push(val);
    } else {
      additive.push(op, rhs);
    }
  }

  // Pass 2: + and -
  let total = additive[0];
  if (typeof total !== 'number') return null;
  for (let idx = 1; idx < additive.length; idx += 2) {
    const op = additive[idx];
    const rhs = additive[idx + 1];
    if (typeof op !== 'string' || typeof rhs !== 'number') return null;
    total = op === '+' ? total + rhs : total - rhs;
    if (!Number.isFinite(total)) return null;
  }

  return Math.round((total + Number.EPSILON) * 100) / 100;
}
