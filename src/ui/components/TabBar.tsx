import type { CSSProperties, ReactNode } from 'react';
import { TabIcon } from './TabIcons';

export interface TabBarItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface TabBarProps {
  items: TabBarItem[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
}

export function TabBar({ items, activeId, onSelect, className = '' }: TabBarProps) {
  return (
    <nav
      className={`rt-glass rt-tabbar ${className}`.trim()}
      style={{ '--rt-tab-count': items.length } as CSSProperties}
      aria-label="하단 내비게이션"
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            aria-current={isActive ? 'page' : undefined}
            data-sfx="none"
            className={`rt-tabbar__item ${isActive ? 'rt-tabbar__item--active' : ''}`.trim()}
            onClick={() => onSelect(item.id)}
          >
            <span className="rt-tabbar__dot" aria-hidden="true" />
            {item.icon ?? <TabIcon id={item.id} />}
            <span className="rt-tabbar__label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
