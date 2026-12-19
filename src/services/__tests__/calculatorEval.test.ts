import { describe, expect, it } from 'vitest';
import {
  appendCalcToken,
  evaluateCalcExpression,
  hasCalcOperator,
} from '../calculatorEval';

describe('calculatorEval — safe zero-eval Quick-Add calculator', () => {
  it('evaluates basic arithmetic with standard precedence', () => {
    expect(evaluateCalcExpression('12+8')).toBe(20);
    expect(evaluateCalcExpression('10+2×3')).toBe(16);
    expect(evaluateCalcExpression('20-5.5')).toBe(14.5);
    expect(evaluateCalcExpression('15÷4')).toBe(3.75);
    expect(evaluateCalcExpression('100/3')).toBe(33.33);
    expect(evaluateCalcExpression('12.50 + 4.20 - 1.70')).toBe(15);
  });

  it('handles division by zero and malformed input safely', () => {
    expect(evaluateCalcExpression('10÷0')).toBeNull();
    expect(evaluateCalcExpression('')).toBeNull();
    expect(evaluateCalcExpression('abc')).toBeNull();
    expect(evaluateCalcExpression('12+')).toBe(12);
    expect(evaluateCalcExpression('-5+10')).toBe(5);
  });

  it('detects active arithmetic operators', () => {
    expect(hasCalcOperator('12.50')).toBe(false);
    expect(hasCalcOperator('-12.50')).toBe(false);
    expect(hasCalcOperator('12+5')).toBe(true);
    expect(hasCalcOperator('12×3')).toBe(true);
  });

  it('appends tokens cleanly without duplicate operators or decimals', () => {
    expect(appendCalcToken('', '5')).toBe('5');
    expect(appendCalcToken('0', '7')).toBe('7');
    expect(appendCalcToken('12.3', '.')).toBe('12.3');
    expect(appendCalcToken('12+', '×')).toBe('12×');
    expect(appendCalcToken('12+3.4', '.')).toBe('12+3.4');
    expect(appendCalcToken('12+3', '.')).toBe('12+3.');
    expect(appendCalcToken('12+', '0')).toBe('12+0');
  });
});
