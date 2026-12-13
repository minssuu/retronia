import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { APP_ROUTES, normalizeRoute } from './router';
import { FakeAuthService, LocalProfileStore } from '@/services';

describe('App routing & login flow', () => {
  beforeEach(() => {
    window.location.hash = '#/login';
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('guards /dev/preview to dev mode only', () => {
    expect(normalizeRoute('#/dev/preview', true)).toBe('/dev/preview');
    expect(normalizeRoute('#/dev/preview', false)).toBe('/login');
  });

  it('navigates cleanly to all 6 required routes', () => {
    for (const route of APP_ROUTES) {
      expect(normalizeRoute(`#${route}`, false)).toBe(route);
    }
  });

  it('validates login inputs and shows auth service errors', async () => {
    const user = userEvent.setup();
    render(
      <App
        service={new FakeAuthService(0)}
        profiles={new LocalProfileStore()}
        isDev={true}
      />,
    );

    await user.click(screen.getByRole('button', { name: '로그인' }));
    expect(screen.getByText('이메일을 입력해 주세요.')).toBeInTheDocument();
    expect(screen.getByText('비밀번호를 입력해 주세요.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('이메일'), 'fail@retronia.test');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByText('이메일 또는 비밀번호가 맞지 않아요.')).toBeInTheDocument();
    });
  });

  it('transitions first-time user (prologue unseen) to /prologue after login', async () => {
    const user = userEvent.setup();
    const profiles = new LocalProfileStore();
    profiles.resetProfile('mock_user_first_retronia_app');

    render(<App service={new FakeAuthService(0)} profiles={profiles} isDev={true} />);

    await user.type(screen.getByLabelText('이메일'), 'first@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('프롤로그 화면')).toBeInTheDocument();
    });
  });

  it('transitions returning user (prologueSeen=true) to /home after login', async () => {
    const user = userEvent.setup();
    const profiles = new LocalProfileStore();
    profiles.markPrologueSeen('mock_user_lucid_retronia_app');

    render(<App service={new FakeAuthService(0)} profiles={profiles} isDev={true} />);

    await user.type(screen.getByLabelText('이메일'), 'lucid@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });
  });

  it('renders dev preview when isDev=true', () => {
    window.location.hash = '#/dev/preview';
    render(<App service={new FakeAuthService(0)} profiles={new LocalProfileStore()} isDev={true} />);
    expect(screen.getByLabelText('개발 전용 컴포넌트 미리보기')).toBeInTheDocument();
  });

  it('renders confirmed 5-item TabBar (홈·스토리·필드·옷장·메뉴) and opens field sheet', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/home';
    const noopGame = () => ({
      start: () => {},
      pause: () => {},
      resume: () => {},
      resize: () => {},
      input: () => {},
      dialogueDone: () => {},
      destroy: () => {},
      on: () => () => {},
    });
    render(
      <App
        service={new FakeAuthService(0)}
        profiles={new LocalProfileStore()}
        isDev={true}
        createGameFn={noopGame}
      />,
    );

    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    for (const label of ['홈', '스토리', '필드', '옷장', '메뉴']) {
      expect(nav).toHaveTextContent(label);
    }

    await user.click(screen.getByRole('button', { name: '필드' }));
    expect(screen.getByText('자유 전투 필드 (준비 중)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '1-1 전투 셸 바로가기 (/battle)' }));
    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    });
  });
});
