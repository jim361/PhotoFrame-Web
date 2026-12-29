import { captureBlockRoles } from './captureBlockLayout.ts';
import type { FooterElement, FooterPreview } from './previewCapture.ts';
import type { FooterPositions } from './footerPlacement.ts';

export type FooterRect = { x: number; y: number; width: number; height: number };
type MarkedRect = FooterRect & { baseline?: number };
type FooterItem = FooterPreview['elements'][number];
type PlacementLimits = { left: number; right: number; top: number; bottom: number };
type Axis = 'x' | 'y';
const span = { x: 'width', y: 'height' } as const;
const epsilon = 1e-8;

export const slotRole = <T extends FooterElement>(id: T): Exclude<T, 'film'> | 'filmName' =>
  id === 'film' ? 'filmName' : id as Exclude<T, 'film'>;

function extent(boxes: readonly FooterRect[]) {
  const x = Math.min(...boxes.map(box => box.x));
  const y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x,
    height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

// Legacy combined lines share a saved block. Solver roles each own a position.
const unit = (item: FooterItem): keyof FooterPositions => item.slot ? slotRole(item.id) : item.block;

function selectedItems(preview: FooterPreview, selected: FooterElement, group: readonly FooterElement[]) {
  if (selected === 'palette') {
    const element = preview.elements.find(item => item.id === 'palette' && item.slot);
    return element ? { element, members: [element] } : undefined;
  }
  const blockMembers = preview.captureBlock ? preview.elements.filter(({ id }) =>
    captureBlockRoles.some(role => role === slotRole(id))) : [];
  const member = blockMembers.find(item => item.id === selected);
  if (member && preview.captureBlockBounds && preview.captureBlockArea) {
    return { element: member, members: blockMembers, block: { box: preview.captureBlockBounds, bounds: preview.captureBlockArea } };
  }
  const movable = preview.elements.filter(item => item.id !== 'palette' && !blockMembers.includes(item));
  const element = movable.find(item => item.id === selected);
  if (!element) return undefined;
  const grouped = new Set(movable.filter(item => group.includes(item.id)).map(unit));
  const linked = grouped.has(unit(element));
  const members = movable.filter(item => unit(item) === unit(element) || (linked && grouped.has(unit(item))));
  return { element, members };
}

export function footerSelectionGroup(preview: FooterPreview, selected: FooterElement, group: readonly FooterElement[]) {
  const selection = selectedItems(preview, selected, group);
  if (!selection) return;
  const { element, members, block } = selection;
  if (!block && element.slot) {
    const palette = selected === 'palette';
    const region = palette ? undefined : preview.region?.bounds;
    const boundsFor = (item: FooterItem) => region ?? item.slot!;
    const bounds = boundsFor(element), box = element.box;
    const others = palette || region ? preview.elements.filter(item => item.id !== 'palette' && !members.includes(item))
      .map(({ box, baseline }) => ({ ...box, baseline })) : [];
    const movable = members.map(item => {
      const area = boundsFor(item);
      return { left: area.x - item.box.x, top: area.y - item.box.y,
        right: area.x + Math.max(0, area.width - item.box.width) - item.box.x,
        bottom: area.y + Math.max(0, area.height - item.box.height) - item.box.y };
    });
    const left = Math.max(...movable.map(r => r.left)), right = Math.min(...movable.map(r => r.right));
    const top = Math.max(...movable.map(r => r.top)), bottom = Math.min(...movable.map(r => r.bottom));
    const limits = {
      left: box.x + (left > right ? 0 : left), right: box.x + (left > right ? 0 : right),
      top: box.y + (top > bottom ? 0 : top), bottom: box.y + (top > bottom ? 0 : bottom),
    };
    const photo = !palette && preview.photoBounds
      ? { bounds: preview.photoBounds, selection: extent(members.map(item => item.box)) } : undefined;
    function move(delta: { x: number; y: number }, tolerance = { x: 0, y: 0 }) {
      const zero = delta.x === 0 && delta.y === 0;
      const mark = zero ? { box, position: footerPosition(bounds, box), guideX: undefined, guideY: undefined,
        photoGuideX: false, photoGuideY: false }
        : snapFooterBlock(bounds, { ...box, baseline: region ? element.baseline : undefined }, others, delta, tolerance, limits, photo);
      const dx = mark.box.x - box.x, dy = mark.box.y - box.y;
      const moved = Math.hypot(dx, dy) > 1e-7;
      const positions = Object.fromEntries(members.map(item => [slotRole(item.id),
        footerPosition(boundsFor(item), { ...item.box, x: item.box.x + dx, y: item.box.y + dy })]));
      return { ...mark, dx, dy, positions, moved };
    }
    function place(axis: 'x' | 'y', fraction: number) {
      const size = axis === 'x' ? 'width' : 'height';
      const delta = bounds[axis] + Math.max(0, bounds[size] - box[size]) * fraction - box[axis];
      return move(axis === 'x' ? { x: delta, y: 0 } : { x: 0, y: delta });
    }
    return { members, position: footerPosition(bounds, box), canMove: { x: right - left > 1e-8, y: bottom - top > 1e-8 }, move, place };
  }
  const others = preview.elements.filter(item => item.id !== 'palette' && !members.includes(item)).map(({ box, baseline }) => ({ ...box, baseline }));
  const bounds = block?.bounds ?? preview.bounds;
  const box = block?.box ?? extent(members.map(item => item.box));
  const photo = preview.photoBounds && { bounds: preview.photoBounds, selection: box };
  const position = footerPosition(bounds, box);
  function move(delta: { x: number; y: number }, tolerance = { x: 0, y: 0 }) {
    const snapped = snapFooterBlock(bounds, { ...box, baseline: block ? undefined : element.baseline }, others, delta, tolerance, undefined, photo);
    const dx = snapped.box.x - box.x, dy = snapped.box.y - box.y;
    const blocks = new Set(members.map(item => item.block));
    const positions = block ? { captureBlock: footerPosition(bounds, snapped.box) } : Object.fromEntries([...blocks].map(block => {
      const member = extent(members.filter(item => item.block === block).map(item => item.box));
      return [block, footerPosition(bounds, { ...member, x: member.x + dx, y: member.y + dy })];
    }));
    return { ...snapped, dx, dy, positions, moved: Math.hypot(dx, dy) > 1e-7 };
  }
  function place(axis: 'x' | 'y', fraction: number) {
    const size = axis === 'x' ? 'width' : 'height';
    const delta = bounds[axis] + Math.max(0, bounds[size] - box[size]) * fraction - box[axis];
    return move(axis === 'x' ? { x: delta, y: 0 } : { x: 0, y: delta });
  }
  return { members, position, isCaptureBlock: !!block, canMove: { x: bounds.width - box.width > 1e-8, y: bounds.height - box.height > 1e-8 }, move, place };
}

type ArrangeUnit = { key: keyof FooterPositions; box: FooterRect; bounds: FooterRect };

export function footerArrangement(preview: FooterPreview, selected: FooterElement, group: readonly FooterElement[]) {
  const selection = selectedItems(preview, selected, group);
  if (!selection) return;
  const parts = new Map<keyof FooterPositions, FooterItem[]>();
  for (const item of selection.members) {
    const key = unit(item);
    const items = parts.get(key) ?? [];
    items.push(item);
    parts.set(key, items);
  }
  const units: ArrangeUnit[] = selection.block ? [{ key: 'captureBlock', ...selection.block }] : Array.from(parts, ([key, items]) => ({ key,
    box: extent(items.map(item => item.box)), bounds: (key === 'palette' ? undefined : preview.region?.bounds) ?? items[0].slot ?? preview.bounds,
  }));
  const selectionBounds = extent(units.map(({ box }) => box));
  const canAlignSelection = units.length >= 2;
  const canDistribute = units.length >= 3;

  function arrange(axis: Axis, targets: readonly { item: ArrangeUnit; start: number }[]): FooterPositions | undefined {
    const positions: FooterPositions = {};
    for (const { item: { key, box, bounds }, start } of targets) {
      const target = { ...box, [axis]: start };
      // Clamping a command would lose its alignment or alter the other axis on save.
      if (target.x < bounds.x - epsilon || target.y < bounds.y - epsilon ||
        target.x + target.width > bounds.x + bounds.width + epsilon ||
        target.y + target.height > bounds.y + bounds.height + epsilon) return;
      if (Math.abs(start - box[axis]) > epsilon) positions[key] = footerPosition(bounds, target);
    }
    if (Object.keys(positions).length) return positions;
  }

  const slot = selection.element.slot;
  function align(reference: 'photo' | 'selection' | 'slot', axis: Axis, fraction: 0 | .5 | 1) {
    const size = span[axis];
    if (reference !== 'selection') {
      const area = reference === 'slot' || selected === 'palette' ? slot : preview.photoBounds;
      if (!area) return;
      const shift = area[axis] - selectionBounds[axis] + fraction * (area[size] - selectionBounds[size]);
      return arrange(axis, units.map(item => ({ item, start: item.box[axis] + shift })));
    }
    if (!canAlignSelection) return;
    return arrange(axis, units.map(item => ({ item,
      start: selectionBounds[axis] + fraction * (selectionBounds[size] - item.box[size]),
    })));
  }

  function distribute(axis: Axis) {
    if (!canDistribute) return;
    const size = span[axis];
    const used = units.reduce((sum, item) => sum + item.box[size], 0);
    const free = selectionBounds[size] - used;
    if (free < -epsilon) return;
    const gap = Math.max(0, free) / (units.length - 1);
    let start = selectionBounds[axis];
    return arrange(axis, [...units].sort((a, b) => a.box[axis] - b.box[axis]).map(item => {
      const target = { item, start };
      start += item.box[size] + gap;
      return target;
    }));
  }

  return { canAlignSelection, canDistribute, align, distribute };
}

function positionFraction(start: number, length: number, value: number, extent: number) {
  const space = length - extent;
  const end = start + space;
  return space > 1e-8 ? (Math.max(start, Math.min(end, value)) - start) / (end - start) : .5;
}

export function footerPosition(bounds: FooterRect, box: FooterRect) {
  return { x: positionFraction(bounds.x, bounds.width, box.x, box.width),
    y: positionFraction(bounds.y, bounds.height, box.y, box.height) };
}

const axisLines = (start: number, size: number) => [start, start + size / 2, start + size];

function snapAxis(start: number, end: number, requested: number, tolerance: number,
  movingAnchors: readonly number[], anchors: readonly number[], photo?: { lines: number[]; offsets: number[] }) {
  const bounded = Math.max(start, Math.min(end, requested));
  let closest = tolerance;
  let value = bounded;
  let guide: number | undefined;
  let photoGuide = false;
  function scan(lines: readonly number[], offsets: readonly number[], isPhoto: boolean) {
    for (const line of lines) {
      for (const offset of offsets) {
        const target = line - offset;
        const distance = Math.abs(target - bounded);
        if (target >= start - epsilon && target <= end + epsilon && distance < closest) {
          value = Math.max(start, Math.min(end, target));
          guide = line;
          closest = distance;
          photoGuide = isPhoto;
        }
      }
    }
  }
  if (photo) scan(photo.lines, photo.offsets, true);
  scan(anchors, movingAnchors, false);
  return { value, guide, photoGuide };
}

export function snapFooterBlock(bounds: FooterRect, moving: MarkedRect, others: readonly MarkedRect[],
  delta: { x: number; y: number }, tolerance: { x: number; y: number },
  { left, top, right, bottom }: PlacementLimits = { left: bounds.x, top: bounds.y,
    right: bounds.x + Math.max(0, bounds.width - moving.width), bottom: bounds.y + Math.max(0, bounds.height - moving.height) },
  photo?: { bounds: FooterRect; selection: FooterRect }) {
  const xLines = [bounds, ...others].flatMap(box => axisLines(box.x, box.width));
  const yLines = [bounds, ...others].flatMap(box => axisLines(box.y, box.height));
  const photoLines = (axis: Axis) => photo && ({ lines: axisLines(photo.bounds[axis], photo.bounds[span[axis]]),
    offsets: axisLines(photo.selection[axis] - moving[axis], photo.selection[span[axis]]) });
  const x = snapAxis(left, right, moving.x + delta.x, tolerance.x,
    axisLines(0, moving.width), xLines, photoLines('x'));
  const y = snapAxis(top, bottom, moving.y + delta.y, tolerance.y,
    axisLines(0, moving.height), yLines, photoLines('y'));
  // A baseline only aligns with another baseline, not with the edge of a text box.
  if (moving.baseline !== undefined) {
    const baselines = others.flatMap(box => box.baseline === undefined ? [] : [box.baseline]);
    const line = snapAxis(top, bottom, moving.y + delta.y, tolerance.y,
      [moving.baseline - moving.y], baselines);
    if (line.guide !== undefined && (y.guide === undefined ||
      Math.abs(line.value - moving.y - delta.y) <= Math.abs(y.value - moving.y - delta.y))) Object.assign(y, line);
  }
  const box = { ...moving, x: x.value, y: y.value };
  return { box, position: footerPosition(bounds, box), guideX: x.guide, guideY: y.guide,
    photoGuideX: x.photoGuide, photoGuideY: y.photoGuide };
}
