import { describe, expect, it } from 'vitest';
import {
  calculateStageMetrics,
  FakeAuthService,
  formatStoryLineText,
  LocalProfileStore,
  replaceRealNameToken,
  validateEmail,
  validatePassword,
  validateRealName,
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

describe('realName validation, {realName} censorship, and LocalProfileStore', () => {
  it('accepts only Hangul syllables (가-힣) length 1..6', () => {
    expect(validateRealName('')).toBeTruthy();
    expect(validateRealName('ㄱㄴㄷ')).toBeTruthy();
    expect(validateRealName('Lucid')).toBeTruthy();
    expect(validateRealName('인선1')).toBeTruthy();
    expect(validateRealName('인 선')).toBeTruthy();
    expect(validateRealName('가나다라마바사')).toBeTruthy(); // 7 chars

    expect(validateRealName('별')).toBeNull(); // 1 char
    expect(validateRealName('인선')).toBeNull(); // 2 chars
    expect(validateRealName('가나다라마바')).toBeNull(); // 6 chars
  });

  it('replaces {realName} with ■■■ by default and supports future trueEndingUnlocked flag', () => {
    expect(replaceRealNameToken('…찾았다, {realName}.', '인선')).toBe('…찾았다, ■■■.');
    expect(replaceRealNameToken('…찾았다, {realName}.', null)).toBe('…찾았다, ■■■.');
    expect(replaceRealNameToken('…찾았다, {realName}.', '인선', true)).toBe('…찾았다, 인선.');

    expect(
      formatStoryLineText('내 이름은 ___인데..?', { fillBlankWith: '인선' }),
    ).toBe('내 이름은 인선인데..?');
  });

  it('persists realName and prologueSeen per user', () => {
    const store = new LocalProfileStore();
    store.resetProfile('u1');
    expect(store.getProfile('u1').prologueSeen).toBe(false);
    expect(store.getProfile('u1').realName).toBeNull();

    store.setRealName('u1', '인선');
    store.markPrologueSeen('u1');
    expect(store.getProfile('u1').realName).toBe('인선');
    expect(store.getProfile('u1').prologueSeen).toBe(true);
  });
});
