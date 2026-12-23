import { getAppearanceStandingUrl, getLucidBody, getSelectableAppearances } from '@/services';
import { playUiSfx } from '@/app/audio';

/** 여자/남자 루시드 고르기 (프롤로그·설정 공용) */
export function AppearancePicker({
  value,
  onChange,
  compact = false,
}: {
  value: string | null | undefined;
  onChange: (appearanceId: string) => void;
  compact?: boolean;
}) {
  const selectedBody = getLucidBody(value);
  return (
    <div
      className={`rt-lucid-pick ${compact ? 'rt-lucid-pick--compact' : ''}`.trim()}
      role="group"
      aria-label="루시드 외형"
    >
      {getSelectableAppearances().map((item) => {
        const selected = item.body === selectedBody;
        return (
          <button
            key={item.id}
            type="button"
            className={`rt-step rt-press rt-lucid-pick__card ${selected ? 'is-selected' : ''}`.trim()}
            aria-label={compact ? item.name : undefined}
            aria-pressed={selected}
            data-sfx-handled="true"
            data-testid={`lucid-pick-${item.body}`}
            onClick={() => {
              if (selected) return;
              playUiSfx('tap');
              onChange(item.id);
            }}
          >
            <span className="rt-lucid-pick__art" aria-hidden="true">
              <img src={getAppearanceStandingUrl(item.id)} alt="" draggable={false} />
            </span>
            {!compact && <span className="rt-lucid-pick__name">{item.name}</span>}
          </button>
        );
      })}
    </div>
  );
}
