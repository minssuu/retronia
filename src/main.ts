import { StrictMode, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import '@/ui/tokens/tokens.css';
import '@/ui/components/components.css';
import '@/app/app.css';
import { App } from '@/app/App';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('#root 마운트 요소를 찾을 수 없습니다.');
}

createRoot(rootEl).render(createElement(StrictMode, null, createElement(App)));
