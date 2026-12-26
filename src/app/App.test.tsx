import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateGame, GameEventMap, GameEventName } from '@/shared/game-interface';
import {
  createDefaultSaveData,
  FakeAuthService,
  getPrologueScript,
  LocalSaveBackend,
  SaveManager,
} from '@/services';
import { App } from './App';
import { APP_ROUTES, normalizeRoute } from './router';

function createTestServices() {
  const auth = new FakeAuthService(0);
  const backend = new LocalSaveBackend();
  const saves = new SaveManager(backend);
  return { auth, backend, saves };
}

describe('App routing, auth, save persistence, and settings flow', () => {
  beforeEach(() => {
    window.location.hash = '#/login';
    sessionStorage.clear();
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
  });

  afterEach(() => {
    cleanup();
  });

  it('guards /dev/preview to dev mode only and parses recovery hash to /reset-password', () => {
    expect(normalizeRoute('#/dev/preview', true)).toBe('/dev/preview');
    expect(normalizeRoute('#/dev/preview', false)).toBe('/login');
    expect(normalizeRoute('#access_token=abc&type=recovery', false)).toBe('/reset-password');
  });

  it('navigates cleanly to all required routes', () => {
    for (const route of APP_ROUTES) {
      expect(normalizeRoute(`#${route}`, false)).toBe(route);
    }
  });

  it('validates login inputs and shows auth service errors', async () => {
    const user = userEvent.setup();
    const { auth, saves } = createTestServices();
    render(<App service={auth} saves={saves} isDev={true} disableTransitions />);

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

  it('runs full mock flow: login -> prologue -> 1-1 clear -> home -> settings realName -> refresh persists progress', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();

    let emitResult: ((payload: GameEventMap['result']) => void) | null = null;
    const mockCreateGame: CreateGame = (container) => {
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      emitResult = (payload) => {
        for (const fn of listeners.get('result') ?? []) fn(payload);
      };
      return {
        start: () => {},
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on(name, handler) {
          const set = listeners.get(name) ?? new Set();
          set.add(handler as (e: unknown) => void);
          listeners.set(name, set);
          return () => set.delete(handler as (e: unknown) => void);
        },
      };
    };

    const { unmount } = render(
      <App service={auth} saves={saves} isDev={true} createGameFn={mockCreateGame} disableTransitions />,
    );

    // 1) Login as first-time user -> lands on /prologue
    await user.type(screen.getByLabelText('이메일'), 'first@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('프롤로그 화면')).toBeInTheDocument();
    });

    // 2) Play prologue structurally including realName="인선"
    const advanceLine = () => {
      const btn = document.querySelector('.rt-dialog') as HTMLElement;
      fireEvent.click(btn);
      fireEvent.click(btn);
    };
    const prologueLines = getPrologueScript().lines;
    for (const line of prologueLines) {
      if (line.input === 'realName') {
        const realNameInput = screen.getByLabelText(/본명 입력/);
        fireEvent.change(realNameInput, { target: { value: '인선' } });
        fireEvent.click(screen.getByRole('button', { name: '확인' }));
        fireEvent.click(screen.getByRole('button', { name: '이 모습으로 시작' }));
        if (line.text.includes('___')) {
          advanceLine();
        }
      } else {
        advanceLine();
      }
    }

    // 3) Automatically enters 1-1 battle -> emit stage_1_1 clear result
    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
      // 화면이 먼저 뜨고 게임은 다음 순간에 연결된다. 연결 전에 결과를 보내면 사라진다
      expect(emitResult).not.toBeNull();
    });

    act(() => {
      emitResult?.({
        resultId: 'res_flow_1',
        stageId: 'stage_1_1',
        outcome: 'clear',
        elapsedMs: 12_000,
        rewards: { currency: 60, ap: 1, affection: { log: 5 }, itemIds: [] },
        seenEventIds: ['t_intro'],
        joinedCompanions: ['log'],
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('stage-result')).toHaveTextContent('CLEAR!');
    });

    // 4) Go to Home -> verify ◆ 60 currency & saved AP 1
    fireEvent.click(screen.getByRole('button', { name: '필드로' }));
    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '홈' }));
    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });
    expect(screen.getByTestId('home-currency')).toHaveTextContent('◆ 60');
    // 1-1 기본 AP 1 + 별 3개 첫 달성 보너스 1
    expect(saves.getCached()?.skills.ap).toBe(2);

    // 5) Settings: change realName to "별이"
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }));
    const settingsInput = screen.getByLabelText(/본명 변경/);
    fireEvent.change(settingsInput, { target: { value: '별이' } });
    fireEvent.click(screen.getByRole('button', { name: '변경' }));

    await waitFor(() => {
      expect(saves.getCached()?.profile.realName).toBe('별이');
    });

    // 6) Simulate page reload (unmount + new SaveManager reading same backend + existing auth session)
    unmount();
    window.location.hash = '#/login';
    const savesAfterReload = new SaveManager(backend);
    render(<App service={auth} saves={savesAfterReload} isDev={true} createGameFn={mockCreateGame} disableTransitions />);

    // Automatically restores session & save and jumps straight to /home with preserved progress!
    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });
    expect(screen.getByTestId('home-currency')).toHaveTextContent('◆ 60');
    expect(savesAfterReload.getCached()?.skills.ap).toBe(2);
    expect(savesAfterReload.getCached()?.story.stars?.stage_1_1).toBe(3);
    expect(savesAfterReload.getCached()?.profile.realName).toBe('별이');
    expect(savesAfterReload.getCached()?.story.clearedStages).toContain('stage_1_1');
  });

  it('transitions returning user (prologueSeen=true) directly to /home after login', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
    });

    render(<App service={auth} saves={saves} isDev={true} disableTransitions />);

    await user.type(screen.getByLabelText('이메일'), 'lucid@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });
  });

  it('renders ResetPasswordScreen when returning with Supabase recovery hash', () => {
    window.location.hash = '#access_token=rec_token_xyz&type=recovery';
    const { auth, saves } = createTestServices();
    render(<App service={auth} saves={saves} isDev={true} disableTransitions />);
    expect(screen.getByLabelText('새 비밀번호 설정 화면')).toBeInTheDocument();
  });

  it('redirects /wardrobe to /shop', () => {
    expect(normalizeRoute('#/wardrobe', false)).toBe('/shop');
    expect(normalizeRoute('#/wardrobe', true)).toBe('/shop');
  });

  it('renders confirmed 5-item TabBar (홈·스토리·필드·상점·강화) and navigates to /shop, /upgrade and /field', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/home';
    const { auth, saves } = createTestServices();
    const launchedStages: string[] = [];
    const noopGame: CreateGame = (_container, options) => {
      launchedStages.push(options.stageId);
      return {
        start: () => {},
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => {},
        on: () => () => {},
      };
    };
    render(<App service={auth} saves={saves} isDev={true} createGameFn={noopGame} disableTransitions />);

    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    for (const label of ['홈', '세계관', '필드', '상점', '강화']) {
      expect(nav).toHaveTextContent(label);
    }
    expect(nav).not.toHaveTextContent('옷장');
    expect(nav).not.toHaveTextContent('스토리');

    // Clicking 상점 tab navigates to /shop screen
    await user.click(within(nav).getByRole('button', { name: '상점' }));
    await waitFor(() => {
      expect(screen.getByLabelText('상점 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/shop');

    // Clicking 강화 tab navigates to /upgrade AP skill tree screen
    await user.click(
      within(screen.getByRole('navigation', { name: '하단 내비게이션' })).getByRole('button', {
        name: '강화',
      }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/upgrade');

    // Return to /home then open /field
    await user.click(
      within(screen.getByRole('navigation', { name: '하단 내비게이션' })).getByRole('button', {
        name: '필드',
      }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('world-zone-zone_1'));
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('1구역 · 로그의 영지');
    expect(screen.queryByText('자유 전투 필드 (준비 중)')).not.toBeInTheDocument();

    // Tapping locked stage 1-2 shows toast and does not open sheet
    await user.click(screen.getByTestId('field-node-stage_1_2'));
    expect(screen.getByText('이전 스테이지를 먼저 클리어해 주세요')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Castle base icon is removed (Log's Castle is now stage_1_6 = 1-5 boss node)
    expect(screen.queryByTestId('field-base-castle')).not.toBeInTheDocument();
    expect(screen.getByTestId('field-node-stage_1_6')).toBeInTheDocument();

    // Tap open Intro (stage_1_1) node -> BottomSheet -> [출전] enters /battle?stage=stage_1_1
    await user.click(screen.getByTestId('field-node-stage_1_1'));
    expect(screen.getByRole('dialog', { name: 'Intro 무너지는 외벽' })).toBeInTheDocument();

    await user.click(screen.getByTestId('field-deploy-btn'));
    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    });
    expect(launchedStages).toEqual(['stage_1_1']);
  });

  it('redirects legacy #/story route to /world and renders WorldScreen via 세계관 tab', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();

    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
      story: {
        clearedStages: ['stage_1_1'],
        seenEventIds: [],
        appliedResultIds: [],
        endings: [],
      },
      party: { joined: ['log'], featuredCompanion: 'log' },
    });

    window.location.hash = '#/story';
    render(<App service={auth} saves={saves} isDev={true} disableTransitions />);

    await waitFor(() => {
      expect(screen.getByLabelText('세계관 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/world');

    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    await user.click(within(nav).getByRole('button', { name: '홈' }));
    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });

    await user.click(
      within(screen.getByRole('navigation', { name: '하단 내비게이션' })).getByRole('button', {
        name: '세계관',
      }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText('세계관 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/world');
  });

  it('redirects away from locked /battle?stage=stage_1_2 when stage_1_1 is not cleared', async () => {
    window.location.hash = '#/battle?stage=stage_1_2';
    const { auth, saves } = createTestServices();
    const launchedStages: string[] = [];
    const mockCreateGame: CreateGame = (_container, options) => {
      launchedStages.push(options.stageId);
      return {
        start: () => {},
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => {},
        on: () => () => {},
      };
    };

    render(<App service={auth} saves={saves} isDev={true} createGameFn={mockCreateGame} disableTransitions />);

    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    expect(launchedStages).toHaveLength(0);
  });

  it('supports visual-novel HomeScreen interactions: affection HUD, tap dialogue, ready toasts, companion switch sheet, and adventure CTA', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    const launchedStages: string[] = [];

    const mockCreateGame: CreateGame = (container, options) => {
      launchedStages.push(options.stageId);
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      return {
        start: () => {},
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on: () => () => {},
      };
    };

    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
      story: {
        clearedStages: ['stage_1_1'],
        seenEventIds: [],
        appliedResultIds: [],
        endings: [],
      },
      party: { joined: ['log'], featuredCompanion: 'log' },
      affection: { log: 42 },
      wallet: { currency: 1240 },
    });

    window.location.hash = '#/login';
    render(<App service={auth} saves={saves} isDev={true} createGameFn={mockCreateGame} disableTransitions />);

    await user.type(screen.getByLabelText('이메일'), 'lucid@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });

    // Affection HUD & currency
    expect(screen.getByTestId('home-affection-hud')).toHaveTextContent('로그');
    expect(screen.getByTestId('home-affection-value')).toHaveTextContent('♥ 42/100');
    expect(screen.getByTestId('home-affection-next')).toHaveTextContent('3단계 해금까지 ♥ 18');
    expect(screen.getByTestId('home-currency')).toHaveTextContent('◆ 1,240');

    // Default illustration is Log stage 1 (.webp)
    expect(screen.getByTestId('home-illust-img')).toHaveAttribute(
      'src',
      '/assets/ui/home/log_1.webp',
    );

    // Tap illustration advances dialogue line without duplicating raw {name}
    const dialogBox = document.querySelector('.rt-dialog') as HTMLElement;
    expect(dialogBox).not.toBeNull();
    expect(dialogBox.textContent).not.toContain('{name}');
    await user.click(screen.getByTestId('home-illustration-tap'));
    expect(document.querySelector('.rt-dialog')?.textContent).not.toContain('{name}');

    // Right side buttons: 선물 -> 선물 바텀시트(보유 선물 없으면 상점 안내), 호감도 -> 일러스트 설정 시트, 동행 -> 대표 동료 선택
    const sideActions = screen.getByRole('complementary', { name: '동료 상호작용' });
    await user.click(within(sideActions).getByRole('button', { name: '선물' }));
    const giftSheet = screen.getByTestId('home-gift-sheet');
    expect(giftSheet).toHaveTextContent('로그에게 선물하기');
    expect(within(giftSheet).getByTestId('home-gift-empty')).toHaveTextContent(
      '상점 선물 코너에서 사 올 수 있어요.',
    );
    await user.click(within(giftSheet).getByTestId('home-gift-close-btn'));

    // Open 호감도 sheet, verify 4단계 is "준비 중" & disabled, select 2단계 -> updates main home illustration
    await user.click(within(sideActions).getByRole('button', { name: '호감도' }));
    const affSheet = screen.getByRole('dialog', { name: '로그 호감도' });
    expect(within(affSheet).getByTestId('affection-sheet-value')).toHaveTextContent('♥ 42/100');
    expect(within(affSheet).getByTestId('affection-sheet-status')).toHaveTextContent(
      '3단계 해금까지 ♥ 18',
    );
    const stage4Card = within(affSheet).getByTestId('affection-stage-card-4');
    expect(stage4Card).toBeDisabled();
    expect(stage4Card).toHaveTextContent('준비 중');

    await user.click(within(affSheet).getByTestId('affection-stage-card-2'));
    expect(screen.getByText('2단계 일러스트로 설정했어요')).toBeInTheDocument();
    expect(screen.getByTestId('home-illust-img')).toHaveAttribute(
      'src',
      '/assets/ui/home/log_2.webp',
    );
    await user.click(within(affSheet).getByRole('button', { name: '닫기' }));

    // Open 동행 sheet: Crack is temporarily selectable for testing even though party.joined only has log
    await user.click(within(sideActions).getByRole('button', { name: '동행' }));
    const companionSheet = screen.getByRole('dialog', { name: '대표 동료 선택' });
    await user.click(within(companionSheet).getByRole('button', { name: /크랙/ }));
    expect(screen.getByTestId('home-affection-hud')).toHaveTextContent('크랙');
    expect(screen.getByTestId('home-illust-img')).toHaveAttribute(
      'src',
      '/assets/ui/home/crack_1.webp',
    );

    // Adventure CTA launches next uncleared stage (1-2)
    const adventureBtn = screen.getByTestId('home-adventure-btn');
    expect(adventureBtn).toHaveTextContent('1-1 눈 절벽');
    await user.click(adventureBtn);
    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    });
    expect(launchedStages).toEqual(['stage_1_2']);
  });

  it('switches between Zone 1 and Zone 2 on FieldMapScreen, locks Zone 2 before 1-5 clear, and opens 2-1 WIP sheet after 1-5 clear', async () => {
    const user = userEvent.setup();
    const noopGame: CreateGame = () => ({
      start: () => {},
      pause: () => {},
      resume: () => {},
      resize: () => {},
      input: () => {},
      dialogueDone: () => {},
      destroy: () => {},
      on: () => () => {},
    });

    // 1) Before 1-5 cleared: default Zone 1 -> switch to Zone 2 -> all locked with zone-lock toast
    const { auth: authLocked, saves: savesLocked } = createTestServices();
    window.location.hash = '#/field';
    const view1 = render(
      <App service={authLocked} saves={savesLocked} isDev={true} createGameFn={noopGame} disableTransitions />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('world-zone-zone_1'));
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('1구역 · 로그의 영지');
    expect(screen.getByTestId('field-zone-prev')).toBeDisabled();
    expect(screen.getByTestId('field-zone-next')).not.toBeDisabled();

    // Switch to Zone 2 using ▶ button
    await user.click(screen.getByTestId('field-zone-next'));
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('2구역 · 크랙의 구역');
    expect(screen.queryByTestId('field-base-castle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('field-lucid-marker')).not.toBeInTheDocument();

    // Tapping 2-1 while 1-5 is not cleared shows "1구역을 먼저 클리어해 주세요"
    await user.click(screen.getByTestId('field-node-stage_2_1'));
    expect(screen.getByText('1구역을 먼저 클리어해 주세요')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Tapping zone badge opens zone selector sheet and switches back to Zone 1
    await user.click(screen.getByTestId('field-zone-badge'));
    expect(screen.getByRole('dialog', { name: '구역 선택' })).toBeInTheDocument();
    await user.click(screen.getByTestId('field-zone-option-zone_1'));
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('1구역 · 로그의 영지');

    view1.unmount();

    // 2) After 1-5 cleared: entering /field defaults to Zone 2 with 2-1 open ("준비 중" + disabled 출전)
    const { auth: authUnlocked, backend: backendUnlocked, saves: savesUnlocked } =
      createTestServices();
    await backendUnlocked.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
      story: {
        clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6'],
        seenEventIds: [],
        appliedResultIds: [],
        endings: [],
      },
      party: { joined: ['log'], featuredCompanion: 'log' },
    });

    window.location.hash = '#/login';
    render(
      <App service={authUnlocked} saves={savesUnlocked} isDev={true} createGameFn={noopGame} disableTransitions />,
    );
    await user.type(screen.getByLabelText('이메일'), 'lucid@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });
    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    await user.click(within(nav).getByRole('button', { name: '필드' }));

    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('world-zone-zone_2'));
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('2구역 · 크랙의 구역');
    expect(screen.getByTestId('field-lucid-marker')).toBeInTheDocument();

    // Locked 2-2 shows standard previous-stage toast
    await user.click(screen.getByTestId('field-node-stage_2_2'));
    expect(screen.getByText('이전 스테이지를 먼저 클리어해 주세요')).toBeInTheDocument();

    // Open 2-1 opens playable BottomSheet with crack_hideout preview and enabled [출전]
    await user.click(screen.getByTestId('field-node-stage_2_1'));
    const sheet = screen.getByRole('dialog', { name: '2-1 크랙의 아지트' });
    expect(sheet).toHaveTextContent('미클리어');
    expect(sheet).toHaveTextContent('크랙 +5');
    const thumb = sheet.querySelector('img') as HTMLImageElement;
    expect(thumb.getAttribute('src')).toMatch(/assets\/game\/backgrounds\/crack_hideout\.jpg$/);
    expect(screen.getByTestId('field-deploy-btn')).not.toBeDisabled();
    await user.click(screen.getByTestId('field-deploy-btn'));
    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/battle?stage=stage_2_1');
  });

  it('logs out from Home SettingsSheet through ConfirmModal back to /login and moves prologue replay into settings', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
      story: {
        clearedStages: ['stage_1_1'],
        seenEventIds: [],
        appliedResultIds: [],
        endings: [],
      },
      party: { joined: ['log'], featuredCompanion: 'log' },
    });

    window.location.hash = '#/login';
    render(<App service={auth} saves={saves} isDev={false} disableTransitions />);

    await user.type(screen.getByLabelText('이메일'), 'lucid@retronia.app');
    await user.type(screen.getByLabelText('비밀번호'), 'password123');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: '설정 열기' }));
    expect(screen.getByTestId('settings-prologue-btn')).toHaveTextContent('프롤로그 다시 보기');
    expect(screen.queryByTestId('settings-dev-preview-btn')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('settings-logout-btn'));
    expect(screen.getByText('로그아웃할까요?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '로그아웃' }));

    await waitFor(() => {
      expect(screen.getByLabelText('로그인 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/login');
  });

  it('supports in-memory guest login with zero auth/save backend calls and fresh save on re-entry', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();

    const signInSpy = vi.spyOn(auth, 'signIn');
    const signUpSpy = vi.spyOn(auth, 'signUp');
    const signOutSpy = vi.spyOn(auth, 'signOut');
    const loadSpy = vi.spyOn(saves, 'load');
    const mutateSpy = vi.spyOn(saves, 'mutateAndSave');
    const fetchSpy = vi.spyOn(backend, 'fetchSave');
    const upsertSpy = vi.spyOn(backend, 'upsertSave');

    let emitResult: ((payload: GameEventMap['result']) => void) | null = null;
    const mockCreateGame: CreateGame = (container) => {
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      emitResult = (payload) => {
        for (const fn of listeners.get('result') ?? []) fn(payload);
      };
      return {
        start: () => {},
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on(name, handler) {
          const set = listeners.get(name) ?? new Set();
          set.add(handler as (e: unknown) => void);
          listeners.set(name, set);
          return () => set.delete(handler as (e: unknown) => void);
        },
      };
    };

    window.location.hash = '#/login';
    render(
      <App service={auth} saves={saves} isDev={false} createGameFn={mockCreateGame} disableTransitions />,
    );

    // 게스트 버튼 + 안내문 확인, 기존 "(게스트 플레이 없음)" 제거 확인
    expect(screen.getByTestId('login-guest-btn')).toHaveTextContent('게스트로 시작하기');
    expect(screen.getByTestId('login-guest-note')).toHaveTextContent(
      '게스트는 진행 데이터가 저장되지 않아요. 창을 닫거나 로그아웃하면 처음부터 시작해요.',
    );
    expect(screen.queryByText(/게스트 플레이 없음/)).not.toBeInTheDocument();

    // 게스트 시작 -> 프롤로그 진입
    await user.click(screen.getByTestId('login-guest-btn'));
    await waitFor(() => {
      expect(screen.getByLabelText('프롤로그 화면')).toBeInTheDocument();
    });

    // 프롤로그 본명 입력 + 완료 -> 1-1 전투 진입
    const advanceLine = () => {
      const btn = document.querySelector('.rt-dialog') as HTMLElement;
      fireEvent.click(btn);
      fireEvent.click(btn);
    };
    const prologueLines = getPrologueScript().lines;
    for (const line of prologueLines) {
      if (line.input === 'realName') {
        const realNameInput = screen.getByLabelText(/본명 입력/);
        fireEvent.change(realNameInput, { target: { value: '별빛' } });
        fireEvent.click(screen.getByRole('button', { name: '확인' }));
        fireEvent.click(screen.getByRole('button', { name: '이 모습으로 시작' }));
        if (line.text.includes('___')) {
          advanceLine();
        }
      } else {
        advanceLine();
      }
    }

    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
      // 화면이 먼저 뜨고 게임은 다음 순간에 연결된다. 연결 전에 결과를 보내면 사라진다
      expect(emitResult).not.toBeNull();
    });

    // 1-1 클리어 -> 메인홈 이동
    act(() => {
      emitResult?.({
        resultId: 'guest_res_1_1',
        stageId: 'stage_1_1',
        outcome: 'clear',
        elapsedMs: 12000,
        rewards: { currency: 45, ap: 1, affection: { log: 5 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: ['log'],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId('stage-result')).toHaveTextContent('CLEAR!');
    });
    await user.click(screen.getByRole('button', { name: '필드로' }));
    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: '홈' }));
    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });

    // 게스트로 강화 화면에서 패시브 찍기 -> 메모리 유지 + 서버·저장 호출 0회
    await user.click(screen.getByRole('button', { name: '강화' }));
    await waitFor(() => {
      expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
    });
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('02/02');
    await user.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('01/02');
    // 홈으로 이동(언마운트 플러시) 후 다시 강화로 돌아오면 메모리 세이브에 유지됨
    await user.click(screen.getByRole('button', { name: '홈' }));
    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: '강화' }));
    await waitFor(() => {
      expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
    });
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('01/02');
    expect(screen.getByTestId('upgrade-detail-rank')).toHaveTextContent('1/5');
    await user.click(screen.getByRole('button', { name: '홈' }));
    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });

    // 설정창: "게스트 플레이 중 · 저장 안 됨" + "게스트 종료" 확인
    await user.click(screen.getByRole('button', { name: '설정 열기' }));
    expect(screen.getByTestId('settings-guest-banner')).toHaveTextContent(
      '게스트 플레이 중 · 저장 안 됨',
    );
    expect(screen.getByLabelText('본명 변경 (한글 1~6자)')).toHaveValue('별빛');
    expect(screen.getByTestId('settings-logout-btn')).toHaveTextContent('게스트 종료');

    // 게스트 종료 -> 확인 -> 로그인 화면
    await user.click(screen.getByTestId('settings-logout-btn'));
    await user.click(screen.getByRole('button', { name: '게스트 종료' }));
    await waitFor(() => {
      expect(screen.getByLabelText('로그인 화면')).toBeInTheDocument();
    });

    // 서버·저장 서비스 호출 0회 검증
    expect(signInSpy).not.toHaveBeenCalled();
    expect(signUpSpy).not.toHaveBeenCalled();
    expect(signOutSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();
    expect(mutateSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();

    // 다시 게스트로 들어가면 이전 본명·클리어가 남지 않고 새 세이브로 프롤로그부터 시작
    await user.click(screen.getByTestId('login-guest-btn'));
    await waitFor(() => {
      expect(screen.getByLabelText('프롤로그 화면')).toBeInTheDocument();
    });
    expect(window.location.hash).toBe('#/prologue');
  });

  it('persists passive skill tree points across reload and passes party tree to BattleScreen', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    const signed = await auth.signUp('tree@retronia.local', 'pass1234');
    if (!signed.ok) throw new Error('signup failed');
    await saves.mutateAndSave(signed.data.user.id, (cur) => ({
      ...cur,
      profile: { realName: '테스터', prologueSeen: true },
      story: {
        ...cur.story,
        clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3'],
      },
      party: {
        joined: ['log'],
        featuredCompanion: 'log',
      },
    }));

    let capturedSkillsData: unknown = null;
    const mockGame: CreateGame = (host, options) => {
      capturedSkillsData = options.data.skills;
      const canvas = document.createElement('canvas');
      host.appendChild(canvas);
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      return {
        start: () => {},
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on(name, handler) {
          const set = listeners.get(name) ?? new Set();
          set.add(handler as (e: unknown) => void);
          listeners.set(name, set);
          return () => set.delete(handler as (e: unknown) => void);
        },
      };
    };

    window.location.hash = '#/upgrade';
    const first = render(
      <App service={auth} saves={saves} isDev={false} createGameFn={mockGame} disableTransitions />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
      expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('03/03');
    });

    // 패시브 2회 찍기 -> 언마운트(새로고침 시뮬레이션) 시 즉시 저장 플러시
    await user.click(screen.getByTestId('upgrade-plus-btn'));
    await user.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('01/03');
    first.unmount();
    await waitFor(() => {
      expect(saves.getCached()?.skills.tree).toEqual({ attack: { atk_base: 2 } });
    });

    // 새 SaveManager 인스턴스로 새로고침 후 복원 확인
    const freshSaves = new SaveManager(backend);
    window.location.hash = '#/upgrade';
    render(
      <App
        service={auth}
        saves={freshSaves}
        isDev={false}
        createGameFn={mockGame}
        disableTransitions
      />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
      expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('01/03');
      expect(screen.getByTestId('upgrade-detail-rank')).toHaveTextContent('2/5');
    });

    // 전투 진입 시 options.data.skills.tree에 현재 파티 동료(log) 트리 값이 담겨 전달됨
    await user.click(screen.getByRole('button', { name: '필드' }));
    await waitFor(() => {
      expect(screen.getByLabelText('필드 지도 화면')).toBeInTheDocument();
    });
    window.location.hash = '#/battle?stage=stage_1_1';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await waitFor(() => {
      expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    });
    expect(capturedSkillsData).toEqual({ tree: { attack: { atk_base: 2 } } });
  });

  it('buys heal packs on /shop, persists across reload, and redirects /wardrobe to /shop', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    const signed = await auth.signUp('shopper@retronia.local', 'pass1234');
    if (!signed.ok) throw new Error('signup failed');
    await saves.mutateAndSave(signed.data.user.id, (cur) => ({
      ...cur,
      profile: { realName: '상인', prologueSeen: true },
      wallet: { currency: 100 },
      inventory: { healPack: 0 },
    }));

    // /wardrobe 접근 시 /shop으로 리디렉트
    window.location.hash = '#/wardrobe';
    const first = render(<App service={auth} saves={saves} isDev={false} disableTransitions />);
    await waitFor(() => {
      expect(screen.getByLabelText('상점 화면')).toBeInTheDocument();
      expect(screen.getByTestId('shop-currency')).toHaveTextContent('◆ 100');
    });
    expect(window.location.hash).toBe('#/shop');

    // 1회 구매: 100 -> 40코인, 보유 0 -> 1, 버튼 '코인 부족' 비활성화
    await user.click(screen.getByTestId('shop-buy-healpack'));
    await waitFor(() => {
      expect(screen.getByTestId('shop-currency')).toHaveTextContent('◆ 40');
      expect(screen.getByTestId('shop-healpack-owned')).toHaveTextContent('보유 1개');
      expect(screen.getByTestId('shop-buy-healpack')).toBeDisabled();
      expect(screen.getByTestId('shop-buy-healpack')).toHaveTextContent('코인 부족');
    });
    first.unmount();

    // 새로고침 후에도 코인 40 · 회복팩 1개 유지
    const freshSaves = new SaveManager(backend);
    window.location.hash = '#/shop';
    render(<App service={auth} saves={freshSaves} isDev={false} disableTransitions />);
    await waitFor(() => {
      expect(screen.getByTestId('shop-currency')).toHaveTextContent('◆ 40');
      expect(screen.getByTestId('shop-healpack-owned')).toHaveTextContent('보유 1개');
    });
  });

  it('buys gifts in /shop, gives a gift on /home, records in notebook without leaking numbers, and persists across reload', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    const signed = await auth.signUp('hong@retronia.local', 'pass1234');
    if (!signed.ok) throw new Error('signup failed');

    await saves.mutateAndSave(signed.data.user.id, (cur) => ({
      ...cur,
      profile: { realName: '홍길동', prologueSeen: true },
      party: { joined: ['log', 'crack'], featuredCompanion: 'log' },
      affection: { log: 10 },
      wallet: { currency: 300 },
    }));

    window.location.hash = '#/shop';
    const first = render(<App service={auth} saves={saves} isDev={false} disableTransitions />);

    await waitFor(() => {
      expect(screen.getByTestId('shop-currency')).toHaveTextContent('◆ 300');
    });

    // 선물 코너에서 고양이 인형(◆60) 2개 구매
    await user.click(screen.getByTestId('shop-gift-cell-g_plush'));
    await user.click(screen.getByTestId('shop-qty-plus'));
    expect(screen.getByTestId('shop-qty-value')).toHaveTextContent('2');
    expect(screen.getByTestId('shop-item-price')).toHaveTextContent('◆ 120');

    await user.click(screen.getByTestId('shop-buy-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('shop-currency')).toHaveTextContent('◆ 180');
      expect(screen.getByTestId('shop-item-owned')).toHaveTextContent('보유 2개');
    });

    // 홈으로 이동해 로그에게 선물 주기
    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    await user.click(within(nav).getByRole('button', { name: '홈' }));
    await waitFor(() => {
      expect(screen.getByTestId('home-gift-btn')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('home-gift-btn'));
    const sheet = screen.getByTestId('home-gift-sheet');
    expect(within(sheet).getByTestId('home-gift-unknown-g_plush')).toHaveTextContent('?');

    await user.click(within(sheet).getByTestId('home-gift-give-btn'));

    // 반응 연출 + 대사 + 수첩 첫 기록 토스트 + 숫자 변동 비노출(♥ UP만)
    await waitFor(() => {
      expect(screen.getByTestId('home-gift-reaction')).toHaveAttribute('data-reaction-tier', 'love');
      expect(screen.getByTestId('gift-notebook-recorded-toast')).toHaveTextContent('수첩에 기록됨');
      expect(screen.getByTestId('home-gift-affection-mood')).toHaveTextContent('♥ UP');
      expect(screen.getByTestId('home-gift-affection-mood').textContent).not.toMatch(/\+10/);
      expect(document.querySelector('.rt-dialog')).toHaveTextContent(
        '…이건 왜. …아니, 돌려주진 않는다.',
      );
    });

    // 다시 선물 시트 -> 수첩 열기 -> 알아낸 취향 1 / 14 확인
    await user.click(screen.getByTestId('home-gift-btn'));
    expect(screen.getByTestId('home-gift-stamp-g_plush')).toHaveAttribute(
      'data-reaction-tier',
      'love',
    );
    await user.click(screen.getByTestId('home-gift-notebook-btn'));
    const notebook = screen.getByTestId('home-gift-notebook');
    expect(within(notebook).getByTestId('home-notebook-progress')).toHaveTextContent(
      '알아낸 취향 1 / 16',
    );
    expect(within(notebook).getByTestId('home-notebook-cell-g_plush')).toHaveAttribute(
      'data-known',
      'true',
    );
    expect(within(notebook).getByTestId('home-notebook-cell-g_coffee')).toHaveAttribute(
      'data-known',
      'false',
    );

    // 새로고침 후에도 선물 수첩 기록·호감도 유지
    first.unmount();
    const freshSaves = new SaveManager(backend);
    window.location.hash = '#/home';
    render(<App service={auth} saves={freshSaves} isDev={false} disableTransitions />);
    await waitFor(() => {
      expect(screen.getByTestId('home-affection-value')).toHaveTextContent('♥ 20/100');
    });
  });

  it('plays wedding cutscene when giving g_ring at affection 100, persists marriage, and unlocks wedding illustration & notebook stamp', async () => {
    const user = userEvent.setup();
    const { auth, backend, saves } = createTestServices();
    const signed = await auth.signUp('hong-wedding@retronia.local', 'pass1234');
    if (!signed.ok) throw new Error('signup failed');

    await saves.mutateAndSave(signed.data.user.id, (cur) => ({
      ...cur,
      profile: { realName: '홍길동', prologueSeen: true },
      party: { joined: ['log', 'crack'], featuredCompanion: 'log' },
      affection: { log: 100, crack: 50 },
      wallet: { currency: 2500 },
      inventory: { healPack: 0, g_ring: 1 },
    }));

    window.location.hash = '#/home';
    const first = render(<App service={auth} saves={saves} isDev={false} disableTransitions />);

    await waitFor(() => {
      expect(screen.getByTestId('home-gift-btn')).toBeInTheDocument();
    });

    // 로그(호감도 100)에게 결혼반지 주기 -> 웨딩 컷씬 재생
    await user.click(screen.getByTestId('home-gift-btn'));
    await user.click(screen.getByTestId('home-gift-item-g_ring'));
    await user.click(screen.getByTestId('home-gift-give-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('wedding-cutscene')).toBeInTheDocument();
    });
    const cutscene = screen.getByTestId('wedding-cutscene');

    // 고백 장면: 화면을 눌러 바로 시작하고, 대사 8줄을 끝까지 넘긴다
    await user.click(cutscene);
    for (let i = 0; i < 20 && cutscene.dataset.stage === 'proposal'; i++) {
      await user.click(within(cutscene).getByRole('button', { name: /다음으로|전체 보기/ }));
    }
    expect(cutscene).toHaveAttribute('data-stage', 'cinema');
    expect(cutscene).toHaveAttribute('data-line-index', '7');

    // 기념 카드 전에는 결혼이 저장되지 않는다 (중간에 꺼도 반지가 남는다)
    expect(saves.getCached()?.marriage.log).toBeUndefined();
    expect(saves.getCached()?.inventory.g_ring).toBe(1);

    // 공개 장면은 자동 진행. 화면을 누르면 건너뛰기가 나온다
    expect(screen.queryByTestId('wedding-skip')).not.toBeInTheDocument();
    await user.click(cutscene);
    await user.click(screen.getByTestId('wedding-skip'));
    await waitFor(() => expect(cutscene).toHaveAttribute('data-stage', 'card'), { timeout: 6000 });
    expect(saves.getCached()?.marriage.log?.at).toBeTruthy();
    expect(saves.getCached()?.inventory.g_ring).toBe(0);

    await user.click(screen.getByTestId('wedding-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('wedding-cutscene')).not.toBeInTheDocument();
    }, { timeout: 3000 });

    // 호감도 시트에 웨딩 일러스트 선택지 해금 확인 + 선택
    await user.click(screen.getByTestId('home-affection-btn'));
    const weddingCard = screen.getByTestId('affection-stage-card-wedding');
    expect(weddingCard).toBeInTheDocument();
    await user.click(weddingCard);
    expect(screen.getByText('웨딩 일러스트로 설정했어요')).toBeInTheDocument();
    expect(screen.getByTestId('wedding-replay-btn')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '닫기' }));

    // 수첩 반지 칸에 결혼 도장 확인
    await user.click(screen.getByTestId('home-gift-btn'));
    await user.click(screen.getByTestId('home-gift-notebook-btn'));
    expect(screen.getByTestId('home-notebook-ring-stamp')).toBeInTheDocument();

    // 재마운트 후에도 marriage & homeIllust 'wedding' 유지
    first.unmount();
    const freshSaves = new SaveManager(backend);
    window.location.hash = '#/home';
    render(<App service={auth} saves={freshSaves} isDev={false} disableTransitions />);
    await waitFor(() => {
      expect(screen.getByTestId('home-affection-btn')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('home-affection-btn'));
    expect(screen.getByTestId('affection-stage-card-wedding')).toHaveAttribute(
      'data-stage-state',
      'active',
    );
  }, 20000);
});
