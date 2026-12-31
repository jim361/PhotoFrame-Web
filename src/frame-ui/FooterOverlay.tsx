import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { FooterElement, FooterPreview } from './previewCapture.ts';
import { footerSelectionGroup } from './footerSnap.ts';
import type { FooterRect } from './footerSnap.ts';
import { footerElementLabels } from './footerElementLabels.ts';
import type { FooterPositions } from './footerPlacement';

type Point = { x: number; y: number };
type Element = FooterPreview['elements'][number];
type Mark = ReturnType<NonNullable<ReturnType<typeof footerSelectionGroup>>['move']>;

function rectStyle(rect: FooterRect) {
  return { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`,
    width: `${rect.width * 100}%`, height: `${rect.height * 100}%` };
}

function guideSpan(bounds: FooterRect, photo: FooterRect | undefined, axis: 'x' | 'y') {
  const size = axis === 'x' ? 'width' : 'height';
  const start = Math.min(bounds[axis], photo?.[axis] ?? bounds[axis]);
  const end = Math.max(bounds[axis] + bounds[size], photo ? photo[axis] + photo[size] : start);
  const length = `${(end - start) * 100}%`;
  return axis === 'x' ? { left: `${start * 100}%`, width: length } : { top: `${start * 100}%`, height: length };
}

export function FooterOverlay({ preview, crop, editing = true, showGuides, moveGroup, selected, select, move }: {
  preview?: FooterPreview; crop?: FooterRect; editing?: boolean; showGuides: boolean; moveGroup: readonly FooterElement[]; selected?: FooterElement; select: (id: FooterElement) => void;
  move: (positions: FooterPositions) => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: Point; element: Element; mark?: Mark } | undefined>(undefined);
  const [mark, setMark] = useState<Mark>();
  const keyboard = useRef<{ preview: FooterPreview; element: Element; dx: number; dy: number }>(undefined);
  const selectedElement = preview?.elements.find(element => element.id === selected);
  const lastSelected = useRef<Element>(undefined);
  useLayoutEffect(() => { if (preview) keyboard.current = undefined; }, [preview]);
  useLayoutEffect(() => {
    if (preview) lastSelected.current = selectedElement;
  }, [preview, selectedElement]);
  const selection = selected && preview ? footerSelectionGroup(preview, selected, moveGroup) : undefined;
  const moving = selection?.members;
  const region = preview?.region;
  const photoBounds = selected === 'palette' ? undefined : preview?.photoBounds;
  const guideBounds = selected === 'palette' ? selectedElement?.slot
    : selection?.isCaptureBlock ? preview?.captureBlockArea : region?.bounds ?? selectedElement?.slot ?? preview?.bounds;
  const separatePhoto = photoBounds && (['x', 'y', 'width', 'height'] as const)
    .some(key => !guideBounds || Math.abs(photoBounds[key] - guideBounds[key]) > 1e-8);

  function pointerInFrame(event: PointerEvent<HTMLButtonElement>) {
    const frame = view.current!.getBoundingClientRect();
    // The strip can scroll between pointer events, even with pointer capture.
    return { x: event.clientX - (frame.left ?? 0), y: event.clientY - (frame.top ?? 0),
      width: frame.width, height: frame.height };
  }

  function down(event: PointerEvent<HTMLButtonElement>, element: Element) {
    if (!preview || !event.isPrimary || event.button !== 0 || drag.current) return;
    keyboard.current = undefined;
    event.stopPropagation();
    event.currentTarget.focus?.({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, start: pointerInFrame(event), element };
    select(element.id);
  }

  function motion(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    event.stopPropagation();
    const point = pointerInFrame(event);
    if (!preview || !point.width || !point.height) return;
    const x = point.x - active.start.x, y = point.y - active.start.y;
    if (!active.mark && Math.hypot(x, y) < 3) return;
    active.mark = footerSelectionGroup(preview, active.element.id, moveGroup)?.move(
      { x: x / point.width, y: y / point.height }, { x: 8 / point.width, y: 8 / point.height });
    setMark(active.mark);
  }

  function finish(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    event.stopPropagation();
    drag.current = undefined;
    setMark(undefined);
    if (event.type !== 'pointerup' || !preview) return;
    event.currentTarget.focus?.({ preventScroll: true });
    if (active.mark?.moved) {
      // A commit can synchronously invalidate the capture. Seed the next key from the snapped drag first.
      const { dx, dy, positions } = active.mark;
      keyboard.current = { preview, element: active.element, dx, dy };
      move(positions);
    }
  }

  function nudge(event: KeyboardEvent<HTMLButtonElement>, element: Element) {
    if ((event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) keyboard.current = undefined;
    const direction: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
    const delta = direction[event.key];
    if (!delta || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (drag.current) return;
    select(element.id);
    const step = event.shiftKey ? 8 : 1;
    let run = keyboard.current;
    if (!run || run.element.id !== element.id) {
      if (!preview) return;
      run = { preview, element, dx: 0, dy: 0 };
    }
    const { width, height } = view.current!.getBoundingClientRect();
    if (!width || !height) return;
    // Between rendered frames, accumulate from the last measured bounds, including clamping at an edge.
    const placement = footerSelectionGroup(run.preview, element.id, moveGroup)?.move({
      x: run.dx + step * delta.x / width, y: run.dy + step * delta.y / height,
    });
    if (!placement || Math.hypot(placement.dx - run.dx, placement.dy - run.dy) <= 1e-7) return;
    keyboard.current = { ...run, dx: placement.dx, dy: placement.dy };
    move(placement.positions);
  }

  // The focused button retains its DOM identity while the new capture is pending.
  const pending = keyboard.current?.element ?? lastSelected.current;
  const candidates = preview?.elements ?? (pending && pending.id === selected ? [pending] : []);
  const elements = crop ? candidates.filter(({ box }) => box.x < crop.x + crop.width && box.x + box.width > crop.x
    && box.y < crop.y + crop.height && box.y + box.height > crop.y) : candidates;
  // Project the whole frame behind the crop. Pointer deltas, snapping and groups stay in frame space.
  const projection = crop && rectStyle({ x: -crop.x / crop.width, y: -crop.y / crop.height,
    width: 1 / crop.width, height: 1 / crop.height });
  if (!elements.length && !(showGuides && (region || photoBounds))) return null;
  return <div ref={view} className="frame-footer-overlay" data-editing={editing} role="group"
    aria-label={crop ? '하단 확대 요소 배치' : '프레임 요소 배치'} style={preview ? projection : { ...projection, opacity: 0 }}>
    {showGuides && guideBounds && <div className="frame-footer-reference" style={rectStyle(guideBounds)} aria-hidden="true" />}
    {editing && selection?.isCaptureBlock && preview?.captureBlockBounds && <div className="frame-capture-bounds"
      style={rectStyle({ ...preview.captureBlockBounds, x: preview.captureBlockBounds.x + (mark?.dx ?? 0),
        y: preview.captureBlockBounds.y + (mark?.dy ?? 0) })} aria-hidden="true" />}
    {showGuides && separatePhoto && <div className="frame-footer-reference" data-guide="photo" style={rectStyle(photoBounds)} aria-hidden="true" />}
    {elements.map(element => <button key={element.id} type="button" className="frame-footer-hit"
      data-frame-element={element.id} data-frame-selected={preview && element.id === selected ? true : undefined}
      style={{ ...rectStyle(element.box), pointerEvents: preview ? undefined : 'none' }}
      tabIndex={preview && !crop ? undefined : -1} onBlur={() => { keyboard.current = undefined; }}
      aria-pressed={element.id === selected || (!!moving && moving.includes(element))}
      aria-label={element.text ? `${footerElementLabels[element.id]} · ${element.text}` : footerElementLabels[element.id]}
      onClick={() => select(element.id)} onDoubleClick={event => event.stopPropagation()} onKeyDown={event => nudge(event, element)}
      onPointerDown={event => down(event, element)} onPointerMove={motion} onPointerUp={finish}
      onPointerCancel={finish} onLostPointerCapture={finish} />)}
    {mark && guideBounds && <>
      {moving && moving.map(({ id, box }) => <div key={id} className="frame-footer-outline"
        style={rectStyle({ ...box, x: box.x + mark.dx, y: box.y + mark.dy })} aria-hidden="true" />)}
      {showGuides && mark.guideX !== undefined && <div className="frame-footer-guide vertical" aria-hidden="true"
        data-guide={mark.photoGuideX ? 'photo' : undefined}
        style={{ left: `${mark.guideX * 100}%`, ...guideSpan(guideBounds, mark.photoGuideX ? photoBounds : undefined, 'y') }} />}
      {showGuides && mark.guideY !== undefined && <div className="frame-footer-guide" aria-hidden="true"
        data-guide={mark.photoGuideY ? 'photo' : undefined}
        style={{ top: `${mark.guideY * 100}%`, ...guideSpan(guideBounds, mark.photoGuideY ? photoBounds : undefined, 'x') }} />}
    </>}
  </div>;
}
