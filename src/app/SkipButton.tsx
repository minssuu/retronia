/** 컷씬·프롤로그 오른쪽 위 SKIP 버튼 */
export function SkipButton({
  onSkip,
  tone = 'cyan',
  testId,
}: {
  onSkip: () => void;
  tone?: 'cyan' | 'red';
  testId?: string;
}) {
  return (
    <button
      type="button"
      className={`rt-skip rt-skip--${tone}`}
      aria-label="건너뛰기"
      data-sfx="none"
      data-testid={testId}
      onClick={(event) => {
        event.stopPropagation();
        onSkip();
      }}
    >
      <span className="rt-skip__in">
        SKIP
        <svg viewBox="0 0 11 7" width="16" height="10" aria-hidden="true">
          <path d="M0 0h1v1h1v1h1v1h1v1H3v1H2v1H1v1H0zM5 0h1v1h1v1h1v1h1v1H8v1H7v1H6v1H5zM10 0h1v7h-1z" fill="currentColor" />
        </svg>
      </span>
    </button>
  );
}
