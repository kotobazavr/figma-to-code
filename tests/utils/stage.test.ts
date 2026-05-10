import { describe, it, expect } from 'vitest';
import { stageSuccess, stageFailure } from '../../src/utils/stage';

describe('stageSuccess', () => {
  it('returns status "success" when no warnings are passed', () => {
    const output = stageSuccess({ value: 42 });
    expect(output.status).toBe('success');
  });

  it('returns status "warning" when warnings array is non-empty', () => {
    const output = stageSuccess({ value: 42 }, ['something looks off']);
    expect(output.status).toBe('warning');
  });

  it('carries the result through unchanged', () => {
    const result = { component: { name: 'PaymentCard' } };
    const output = stageSuccess(result);
    expect(output.result).toBe(result);
  });

  it('populates warnings when provided', () => {
    const output = stageSuccess('ok', ['warn-a', 'warn-b']);
    expect(output.warnings).toEqual(['warn-a', 'warn-b']);
  });

  it('has an empty errors array', () => {
    const output = stageSuccess('ok', ['a warning']);
    expect(output.errors).toEqual([]);
  });

  it('returns status "success" when warnings is explicitly empty', () => {
    const output = stageSuccess('ok', []);
    expect(output.status).toBe('success');
  });
});

describe('stageFailure', () => {
  it('returns status "error"', () => {
    const output = stageFailure(['something broke']);
    expect(output.status).toBe('error');
  });

  it('carries the error messages through', () => {
    const output = stageFailure(['err-1', 'err-2']);
    expect(output.errors).toEqual(['err-1', 'err-2']);
  });

  it('has an empty warnings array', () => {
    const output = stageFailure(['err']);
    expect(output.warnings).toEqual([]);
  });
});
