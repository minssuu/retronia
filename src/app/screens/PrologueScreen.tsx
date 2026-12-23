import { useState, type FormEvent } from 'react';
import {
  DEFAULT_APPEARANCE_ID,
  formatStoryLineText,
  getPrologueScript,
  getSpeakerMeta,
  validateRealName,
  type SaveData,
} from '@/services';
import { Button, CyberBackground, DialogBox, GlassPanel } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import { AppearancePicker } from '@/app/AppearancePicker';
import { SkipButton } from '@/app/SkipButton';

export interface PrologueScreenProps {
  saveData: SaveData | null;
  onSaveRealName: (realName: string) => void | Promise<void>;
  onSaveAppearance: (appearanceId: string) => void | Promise<void>;
  onComplete: () => void | Promise<void>;
}

export function PrologueScreen({
  saveData,
  onSaveRealName,
  onSaveAppearance,
  onComplete,
}: PrologueScreenProps) {
  const script = getPrologueScript();

  const [lineIndex, setLineIndex] = useState(0);
  const [savedRealName, setSavedRealName] = useState<string | null>(
    () => saveData?.profile.realName ?? null,
  );
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameConfirmedForLine, setNameConfirmedForLine] = useState(false);
  /** 이름을 적은 다음 루시드 외형(여자/남자)을 고르는 단계 */
  const [pickingAppearance, setPickingAppearance] = useState(false);
  /** 이름을 적기 전에 SKIP을 눌렀으면, 이름·외형만 정하고 바로 끝낸다 */
  const [skipRequested, setSkipRequested] = useState(false);
  const [finished, setFinished] = useState(false);
  const [appearanceDraft, setAppearanceDraft] = useState<string>(
    () => saveData?.wardrobe?.appearanceId ?? DEFAULT_APPEARANCE_ID,
  );

  const currentLine = script.lines[lineIndex] ?? script.lines[script.lines.length - 1]!;
  const meta = getSpeakerMeta(currentLine.speaker);

  // 배경 전환: black_then_log_castle -> flash(빛이 쏟아진다) 이후 로그의 성 분위기 전환
  const castleLit = lineIndex >= 3;
  const hasBlankPlaceholder = currentLine.text.includes('___');
  const needsRealNameInput = currentLine.input === 'realName' && !nameConfirmedForLine;

  const displayText = formatStoryLineText(currentLine.text, {
    realName: savedRealName,
    trueEndingUnlocked: saveData?.flags.trueEndingUnlocked ?? false,
    fillBlankWith:
      currentLine.input === 'realName' && nameConfirmedForLine && hasBlankPlaceholder
        ? savedRealName
        : null,
  });

  const finish = () => {
    if (finished) return;
    setFinished(true);
    void onComplete();
  };

  const handleSkip = () => {
    playUiSfx('tap');
    const nameLineIndex = script.lines.findIndex((line) => line.input === 'realName');
    if (!savedRealName && lineIndex < nameLineIndex) {
      setSkipRequested(true);
      setLineIndex(nameLineIndex);
      return;
    }
    finish();
  };

  const advanceToNext = () => {
    const nextIndex = lineIndex + 1;
    if (nextIndex >= script.lines.length) {
      finish();
      return;
    }
    setNameConfirmedForLine(false);
    setLineIndex(nextIndex);
  };

  const handleRealNameSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = validateRealName(nameInput);
    if (error) {
      setNameError(error);
      playUiSfx('deny');
      return;
    }
    setSavedRealName(nameInput);
    setNameError(null);
    void onSaveRealName(nameInput);
    setPickingAppearance(true);
  };

  const handleAppearanceConfirm = () => {
    void onSaveAppearance(appearanceDraft);
    if (skipRequested) {
      finish();
      return;
    }
    setPickingAppearance(false);

    // 텍스트에 '___'가 없으면 질문형(v0.2)이므로 루시드 대사로 되묻지 않고 바로 다음 줄로 이동
    if (!hasBlankPlaceholder) {
      advanceToNext();
      return;
    }
    setNameConfirmedForLine(true);
  };

  const handleNextLine = () => {
    if (needsRealNameInput || pickingAppearance) return;
    advanceToNext();
  };

  const effectClass = currentLine.effect ? `rt-prologue--fx-${currentLine.effect}` : '';
  const inputPromptText = hasBlankPlaceholder
    ? `“${currentLine.text.replace('___', nameInput || '___')}”`
    : currentLine.text;

  return (
    <main
      className={`rt-screen rt-prologue ${castleLit ? 'rt-prologue--castle' : 'rt-prologue--dark'} ${effectClass}`.trim()}
      aria-label="프롤로그 화면"
      data-effect={currentLine.effect ?? undefined}
      data-line-index={lineIndex}
    >
      <div className="rt-prologue__bg" aria-hidden="true" />
      <CyberBackground />

      {currentLine.effect && (
        <div
          key={`${lineIndex}-${currentLine.effect}`}
          className={`rt-story-fx rt-story-fx--${currentLine.effect}`}
          aria-hidden="true"
        />
      )}

      <header className="rt-screen__topbar">
        <span className="rt-step rt-badge rt-arcade">PROLOGUE</span>
        <div className="rt-prologue__top-right">
          <span className="rt-step rt-badge rt-badge--muted rt-arcade">
            {lineIndex + 1}/{script.lines.length}
          </span>
          {!needsRealNameInput && !pickingAppearance && !finished && (
            <SkipButton testId="prologue-skip" onSkip={handleSkip} />
          )}
        </div>
      </header>

      {/* P1 초상화 자리 (정식 초상 이미지 연결 전에는 비어 있는 슬롯으로 유지) */}
      <div
        className="rt-prologue__stage"
        data-portrait-slot="true"
        data-speaker={currentLine.speaker}
        data-expression={currentLine.expression ?? ''}
      />

      <div className="rt-prologue__bottom">
        {pickingAppearance ? (
          <GlassPanel holo className="rt-realname-card">
            <p className="rt-realname-card__preview" data-testid="appearance-prompt">
              당신의 모습은?
            </p>
            <AppearancePicker value={appearanceDraft} onChange={setAppearanceDraft} />
            <Button variant="primary" size="lg" fullWidth onClick={handleAppearanceConfirm}>
              이 모습으로 시작
            </Button>
            <p className="rt-lucid-pick__hint">나중에 설정에서 바꿀 수 있어요.</p>
          </GlassPanel>
        ) : needsRealNameInput ? (
          <GlassPanel holo className="rt-realname-card">
            {meta.name && (
              <span
                className="rt-dialog__tag"
                style={{
                  position: 'static',
                  justifySelf: 'start',
                  background: meta.color,
                }}
              >
                {meta.name}
              </span>
            )}
            <p className="rt-realname-card__preview" data-testid="realname-prompt">
              {inputPromptText}
            </p>
            <form onSubmit={handleRealNameSubmit} noValidate className="rt-card-stack">
              <div className="rt-field">
                <label htmlFor="prologue-realname" className="rt-field__label">
                  본명 입력 (완성형 한글 1~6자)
                </label>
                <input
                  id="prologue-realname"
                  name="realName"
                  type="text"
                  autoComplete="off"
                  maxLength={6}
                  placeholder="한글 1~6자"
                  value={nameInput}
                  aria-invalid={nameError ? 'true' : undefined}
                  aria-describedby={nameError ? 'prologue-realname-err' : undefined}
                  className={`rt-step rt-field__input ${nameError ? 'rt-field__input--error' : ''}`.trim()}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                />
                {nameError && (
                  <p id="prologue-realname-err" className="rt-field__error" role="alert">
                    {nameError}
                  </p>
                )}
              </div>
              <Button type="submit" variant="primary" size="lg" fullWidth>
                확인
              </Button>
            </form>
          </GlassPanel>
        ) : (
          <DialogBox
            key={`${lineIndex}-${nameConfirmedForLine ? 'confirmed' : 'line'}`}
            speakerName={meta.name}
            speakerColor={meta.color}
            tone={meta.tone}
            expression={currentLine.expression}
            text={displayText}
            onNext={handleNextLine}
          />
        )}
      </div>
    </main>
  );
}
