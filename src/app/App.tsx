import { useEffect, useState } from 'react';
import type { CreateGame } from '@/shared/game-interface';
import {
  authService,
  exitFullscreenIfActive,
  type AuthService,
  type AuthSession,
} from '@/services';
import { OrientationGuard, ToastProvider } from '@/ui/components';
import { useHashRouter } from './router';
import { LoginScreen } from './screens/LoginScreen';
import {
  HomeScreen,
  PrologueScreen,
  StoryMapScreen,
  WardrobeScreen,
} from './screens/PlaceholderScreens';
import { BattleScreen } from './screens/BattleScreen';
import { DevPreviewScreen } from './screens/DevPreviewScreen';

export interface AppProps {
  service?: AuthService;
  isDev?: boolean;
  createGameFn?: CreateGame;
}

export function App({
  service = authService,
  isDev = import.meta.env.DEV,
  createGameFn,
}: AppProps) {
  const { route, navigate } = useHashRouter(isDev);
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    let mounted = true;
    void service.getSession().then((existing) => {
      if (mounted && existing) {
        setSession(existing);
      }
    });
    return () => {
      mounted = false;
    };
  }, [service]);

  const handleAuthenticated = (nextSession: AuthSession, isNewAccount: boolean) => {
    setSession(nextSession);
    navigate(isNewAccount ? '/prologue' : '/home');
  };

  const handleSignOut = () => {
    void service.signOut();
    void exitFullscreenIfActive();
    setSession(null);
    navigate('/login');
  };

  return (
    <ToastProvider>
      <div className="rt-app-shell">
        {route === '/login' && (
          <LoginScreen
            service={service}
            onAuthenticated={handleAuthenticated}
            onNavigate={navigate}
            isDev={isDev}
          />
        )}
        {route === '/prologue' && (
          <PrologueScreen
            session={session}
            onNavigate={navigate}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/home' && (
          <HomeScreen
            session={session}
            onNavigate={navigate}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/story' && (
          <StoryMapScreen
            session={session}
            onNavigate={navigate}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/battle' && (
          <BattleScreen onNavigate={navigate} createGameFn={createGameFn} />
        )}
        {route === '/wardrobe' && (
          <WardrobeScreen
            session={session}
            onNavigate={navigate}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/dev/preview' && isDev && <DevPreviewScreen onNavigate={navigate} />}
      </div>
      <OrientationGuard />
    </ToastProvider>
  );
}
