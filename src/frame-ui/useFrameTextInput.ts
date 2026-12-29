import { useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent, CompositionEvent, FocusEvent, KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { validFrameDesign } from './settings.ts';
import type { DesignFrameSettings } from './settings';

type FrameInputResult = 'ready' | 'invalid' | 'cancelled' | 'unconfirmed';
const saveInputs = new WeakMap<Element, () => FrameInputResult | Promise<FrameInputResult>>();

export function registerFrameInputForSave(input: Element, finish: () => FrameInputResult | Promise<FrameInputResult>) {
  saveInputs.set(input, finish);
  return () => { saveInputs.delete(input); };
}

export function finishFrameInputForSave(field: Element | null) {
  return (field && saveInputs.get(field)?.()) ?? 'ready';
}

export function useFrameTextInput(edit: DesignFrameSettings, field: 'caption' | 'filmName' | 'author' | 'cameraLabel' | 'metadata',
  value: string, onCommit: (value: string) => void, validation?: { maxLength: number; error: (text: string) => string; commitOnBlur?: boolean }) {
  if (field === 'metadata' && !validation) throw new Error('촬영 정보 입력 검증이 필요합니다.');
  const designName = field === 'author' || field === 'cameraLabel';
  const maxLength = validation?.maxLength ?? (field === 'author' ? 60 : field === 'cameraLabel' ? 100 : 40);
  const forbidden = designName || field === 'metadata' ? /[\p{Cc}\p{Cf}]/gu : /\p{Cc}/gu;
  const clean = (text: string) => text.replace(forbidden, '');
  const valid = (text: string) => validation ? text.length <= maxLength && clean(text) === text && !validation.error(text)
    : designName ? validFrameDesign({ [field]: text })
    : text.length <= maxLength && clean(text) === text;
  const [draft, setDraft] = useState<{ edit: DesignFrameSettings; value: string; composing: boolean }>();
  const composition = useRef<DesignFrameSettings | 'discarded' | undefined>(undefined);
  const compositionTail = useRef<string | undefined>(undefined);
  const ref = useRef<HTMLInputElement>(null);
  const finishSave = useRef<((result: FrameInputResult) => void) | undefined>(undefined);
  useLayoutEffect(() => () => {
    if (composition.current === edit) composition.current = 'discarded';
    finishSave.current?.('cancelled');
    finishSave.current = undefined;
  }, [edit]);

  // A different edit may be another photo or an undo. Never carry its predecessor's draft forward.
  if (draft && draft.edit !== edit) setDraft(undefined);
  const active = draft?.edit === edit ? draft : undefined;
  const displayed = active?.value ?? value;
  const invalid = !!active && !active.composing && !valid(displayed);
  const hasControls = clean(displayed) !== displayed;

  function accept(next: string, commit = !validation?.commitOnBlur) {
    if (!valid(next) || !commit) {
      setDraft({ edit, value: next, composing: false });
    } else {
      setDraft(undefined);
      if (next === value) return;
      onCommit(next);
    }
  }

  useLayoutEffect(() => {
    const input = ref.current;
    if (!input) return;
    return registerFrameInputForSave(input, () => {
      if (composition.current === edit) {
        // Blur asks the IME to finalize. Only its end event can release this save.
        const finished = new Promise<FrameInputResult>(resolve => {
          // A host can lose the end event when focus leaves. Release the file commands without saving a partial value.
          const timeout = setTimeout(() => {
            composition.current = 'discarded';
            setDraft(undefined);
            finishSave.current = undefined;
            resolve('unconfirmed');
          }, 2000);
          finishSave.current = result => { clearTimeout(timeout); resolve(result); };
        });
        input.blur();
        return finished;
      }
      if (invalid || !valid(input.value)) return 'invalid';
      if (active && validation?.commitOnBlur) flushSync(() => accept(input.value, true));
      return 'ready';
    });
  });

  return {
    input: {
      ref, maxLength, value: displayed, 'aria-invalid': invalid || undefined,
      'data-frame-draft': active?.composing ? 'composing' : invalid ? 'invalid' : active ? 'pending' : 'ready',
      onBlur(event: FocusEvent<HTMLInputElement>) {
        if (!validation?.commitOnBlur || invalid || composition.current === edit) return;
        if (composition.current === 'discarded' && !active) return;
        accept(event.currentTarget.value, true);
      },
      onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (!validation?.commitOnBlur || composition.current || event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') { event.preventDefault(); accept(event.currentTarget.value, true); }
        if (event.key === 'Escape') { event.preventDefault(); setDraft(undefined); }
      },
      onChange(event: ChangeEvent<HTMLInputElement>) {
        const next = event.target.value;
        const owner = composition.current;
        if (owner === edit) {
          setDraft({ edit, value: next, composing: true });
          return;
        }
        if (next === compositionTail.current) {
          compositionTail.current = undefined;
          return;
        }
        const input = event.nativeEvent as InputEvent | undefined;
        if (input?.isComposing || input?.inputType?.includes('Composition')) {
          if (owner || compositionTail.current !== undefined) return;
          composition.current = edit;
          setDraft({ edit, value: next, composing: true });
          return;
        }
        // A pending end from the previous edit must not block ordinary input.
        compositionTail.current = undefined;
        accept(next);
      },
      onPaste(event: ClipboardEvent<HTMLInputElement>) {
        const pasted = event.clipboardData.getData('text');
        // A single-line input strips CR/LF before onChange, which would bypass the warning.
        if (!/[\r\n]/.test(pasted)) return;
        const input = event.currentTarget;
        event.preventDefault();
        accept(input.value.slice(0, input.selectionStart ?? 0) + pasted + input.value.slice(input.selectionEnd ?? input.value.length));
      },
      onCompositionStart() {
        finishSave.current?.('cancelled');
        finishSave.current = undefined;
        setDraft({ edit, value: ref.current?.value ?? displayed, composing: true });
        composition.current = edit;
        compositionTail.current = undefined;
      },
      onCompositionEnd(event: CompositionEvent<HTMLInputElement>) {
        const owner = composition.current;
        composition.current = undefined;
        if (owner) compositionTail.current = event.currentTarget.value;
        const finish = finishSave.current;
        finishSave.current = undefined;
        if (owner !== edit || (finish && event.data === '')) {
          if (owner === edit) setDraft(undefined);
          finish?.('cancelled');
          return;
        }
        const next = event.currentTarget.value;
        if (finish) {
          flushSync(() => accept(next, true));
          finish(valid(next) ? 'ready' : 'invalid');
        } else {
          const blurred = ref.current !== null && ref.current.ownerDocument.activeElement !== ref.current;
          accept(next, !validation?.commitOnBlur || blurred);
        }
      },
    },
    error: !invalid ? '' : hasControls
      ? '보이지 않는 제어 문자가 있습니다. 프레임에는 마지막으로 적용한 문구가 표시됩니다.'
      : displayed.length > maxLength ? `${maxLength}자 이내로 줄여 주세요. 프레임에는 마지막으로 적용한 문구가 표시됩니다.`
      : validation?.error(displayed) || `${maxLength}자 이내로 줄여 주세요. 프레임에는 마지막으로 적용한 문구가 표시됩니다.`,
    recover: invalid && hasControls ? () => {
      accept(clean(displayed));
      ref.current?.focus();
    } : undefined,
  };
}
