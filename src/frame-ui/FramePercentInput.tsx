import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { registerFrameInputForSave } from './useFrameTextInput.ts';

export function FramePercentInput({ label, value, disabled, readOnly, min = 0, max = 100, step = 0.1, onCommit }: {
  label: string; value: number; disabled?: boolean; readOnly?: boolean; onCommit: (value: number) => void;
  min?: number; max?: number; step?: 0.1 | 1;
}) {
  const [draft, setDraft] = useState<string>();
  const ref = useRef<HTMLInputElement>(null);
  function commit(next: number) {
    setDraft(undefined);
    if (draft === undefined || disabled || readOnly || !Number.isFinite(next)) return;
    const adjusted = Math.max(min, Math.min(max, step === 1 ? Math.round(next) : next));
    onCommit(adjusted);
  }
  useLayoutEffect(() => {
    const input = ref.current;
    if (!input || disabled || readOnly || draft === undefined) return;
    return registerFrameInputForSave(input, () => {
      const next = input.valueAsNumber;
      if (!Number.isFinite(next)) return 'invalid';
      flushSync(() => commit(next));
      return 'ready';
    });
  });
  return <input ref={ref} type="number" aria-label={label} min={min} max={max} step={step} disabled={disabled} readOnly={readOnly}
    value={draft ?? (step === 1 ? value : Math.round(value * 10) / 10)} onChange={event => setDraft(event.target.value)}
    onBlur={event => commit(event.target.valueAsNumber)}
    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}
