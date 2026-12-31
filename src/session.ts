import type { Photo } from './photos';
import { newPhotoEdit } from './frameDefaults.ts';
type Snapshot = { photos: Photo[]; selected: string | undefined; draft?: Photo['edit'] };
type HistoryEntry = Snapshot & { keepSelection?: boolean };
export type Session = Snapshot & { back: HistoryEntry[]; forward: HistoryEntry[] };
type Action =
  | { type: 'add'; photos: Photo[] }
  | { type: 'remove'; id: string }
  | { type: 'select'; id: string }
  | { type: 'patch'; id: string; patch: Partial<Photo['edit']> }
  | { type: 'draft'; patch: Partial<Photo['edit']> }
  | { type: 'batch'; photos: Photo[]; focusId?: string }
  | RestoreSettings
  | { type: 'undo' | 'redo' };

export type RestoreSettings = { type: 'restoreSettings'; expected: Session; edits: Photo['edit'][]; variants?: { index: number; id: string; number: number }[] };

// Symbol survives immutable photo spreads but never enters JSON. Keep only a
// reference to the file already opened in this tab, never a path or extra copy.
const source = Symbol('openedFile');
export function withSource(photo: Photo, file: File) {
  return { ...photo, [source]: file };
}
export function sourceFile(photo: Photo) {
  return (photo as Photo & { [source]?: File })[source];
}

export function needsProtection(state: Session, temporaryLogos: boolean, pending: boolean) {
  return !!(state.photos.length || state.draft || temporaryLogos || pending);
}

export function session(photos: Photo[] = [], selected = photos[0]?.id): Session {
  return { photos, selected, back: [], forward: [] };
}

// Object URLs remain usable until no reachable version can display that photo.
export function retainedPhotos(state: Session) {
  const kept = new Map<string,Photo>();
  for (const snapshot of [state,...state.back,...state.forward]) {
    for (const photo of snapshot.photos) kept.set(photo.src,photo);
  }
  return kept;
}

// Keep only references to the photos and immutable edit objects. Never duplicate file bytes.
export function reduce(state: Session, action: Action): Session {
  const { photos, selected, draft, back, forward } = state;
  const current = { photos, selected, draft };
  switch (action.type) {
    case 'restoreSettings': {
      if (state !== action.expected) return state;
      if (action.variants) {
        const rows = action.variants;
        if (!photos.length || rows.length !== action.edits.length || rows.length > 512
          || new Set(rows.map(row => row.id)).size !== rows.length
          || rows.some(row => !photos[row.index]) || photos.some(photo => !rows.some(row => row.id === photo.id))) return state;
        const restored = rows.map(({ index, id, number }, i) => {
          const photo = photos[index];
          const name = id === photo.id ? photo.name : photo.name.replace(/(\.[^.]+)?$/, ' (시안 ' + number + ')$1');
          return { ...photo, id, name, edit: action.edits[i] };
        });
        return { photos: restored, selected, back: [...back.slice(-49), current], forward: [] };
      }
      if (action.edits.length !== (photos.length || 1)) return state;
      const restored = photos.length
        ? { photos: photos.map((photo, index) => ({ ...photo, edit: action.edits[index] })), selected }
        : { photos, selected, draft: action.edits[0] };
      return { ...restored, back: [...back.slice(-49), current], forward: [] };
    }
    case 'add': {
      if (!action.photos.length) return state;
      // Import is not an edit. Rebase both stacks so undo never loses a newly opened file.
      const append = (snapshot: HistoryEntry): HistoryEntry => ({
        keepSelection: snapshot.keepSelection,
        // A draft is a layout only. Bind it to each file in the initial import,
        // including earlier versions so undo can change the layout without losing files.
        photos: [...snapshot.photos, ...action.photos.map(photo => snapshot.draft
          ? { ...photo, edit: structuredClone(snapshot.draft) } : photo)],
        selected: snapshot.selected ?? action.photos[0].id,
      });
      return { ...append(current), selected: action.photos[0].id, back: back.map(append), forward: forward.map(append) };
    }
    case 'remove': {
      const index = photos.findIndex(p => p.id === action.id);
      if (index < 0) return state;
      const rest = photos.filter(p => p.id !== action.id);
      const next = action.id === selected ? (rest[index] ?? rest[index-1])?.id : selected;
      return { photos: rest, selected: next, back: [...back.slice(-49), current], forward: [] };
    }
    case 'select': return photos.some(p => p.id === action.id) ? { ...state, selected: action.id } : state;
    case 'undo':
    case 'redo': {
      const undo = action.type === 'undo';
      const stack = undo ? back : forward;
      const target = stack.at(-1);
      if (!target) return state;
      // A removed photo may not exist on the other side of the history boundary.
      const restore = target.keepSelection ? selected : target.selected;
      const inverse = { ...current, keepSelection: target.keepSelection,
        selected: photos.some(p => p.id === restore) ? restore : selected };
      return { photos: target.photos, draft: target.draft, selected: restore, back: undo ? back.slice(0,-1) : [...back,inverse],
        forward: undo ? [...forward,inverse] : forward.slice(0,-1) };
    }
    case 'draft': {
      if (photos.length) return state;
      const edit = draft ?? newPhotoEdit();
      const next = { ...edit, ...action.patch };
      if (JSON.stringify(next) === JSON.stringify(edit)) return state;
      return { ...current, draft: next, back: [...back.slice(-49), current], forward: [] };
    }
    case 'batch':
    case 'patch': {
      const changed = action.type === 'batch' ? action.photos : photos.map(photo => photo.id !== action.id
        ? photo : { ...photo, edit: { ...photo.edit, ...action.patch } });
      if (!changed.some((photo, i) => photo !== photos[i] && JSON.stringify(photo.edit) !== JSON.stringify(photos[i].edit))) return state;
      const entry = action.type === 'batch' ? { ...current, keepSelection: true } : current;
      const focus = action.type === 'batch' ? action.focusId : undefined;
      return { photos: changed, selected: focus ?? selected, back: [...back.slice(-49), entry], forward: [] };
    }
  }
}
