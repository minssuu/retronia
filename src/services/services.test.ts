import { describe, expect, it } from 'vitest';
import {
  calculateStageMetrics,
  FakeAuthService,
  validateEmail,
  validatePassword,
} from '@/services';

describe('viewport stage pixel metrics', () => {
  it('caps DPR at 2 and calculates backing & virtual pixels for 390x490', () => {
    const metrics = calculateStageMetrics(390, 490, 3);
    expect(metrics.cssWidth).toBe(390);
    expect(metrics.cssHeight).toBe(490);
    expect(metrics.dpr).toBe(2);
    expect(metrics.backingWidth).toBe(780);
    expect(metrics.backingHeight).toBe(980);
    expect(metrics.virtualHeight).toBe(300);
    expect(metrics.virtualWidth).toBeCloseTo(238.78, 1);
  });
});

describe('FakeAuthService & validators', () => {
  it('validates email and password rules', () => {
    expect(validateEmail('')).toBeTruthy();
    expect(validateEmail('bad-email')).toBeTruthy();
    expect(validateEmail('lucid@retronia.app')).toBeNull();

    expect(validatePassword('')).toBeTruthy();
    expect(validatePassword('1234567')).toBeTruthy();
    expect(validatePassword('12345678')).toBeNull();
  });

  it('signs in, handles deterministic errors, and signs out', async () => {
    const auth = new FakeAuthService(0);

    const fail = await auth.signIn('fail@retronia.test', 'password123');
    expect(fail.ok).toBe(false);
    if (!fail.ok) expect(fail.error.code).toBe('INVALID_CREDENTIALS');

    const ok = await auth.signIn('lucid@retronia.app', 'password123');
    expect(ok.ok).toBe(true);
    expect(await auth.getSession()).not.toBeNull();

    await auth.signOut();
    expect(await auth.getSession()).toBeNull();
  });

  it('handles duplicate email on signup and password reset', async () => {
    const auth = new FakeAuthService(0);

    const taken = await auth.signUp('taken@retronia.test', 'password123');
    expect(taken.ok).toBe(false);
    if (!taken.ok) expect(taken.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const reset = await auth.requestPasswordReset('lucid@retronia.app');
    expect(reset.ok).toBe(true);
  });
});
