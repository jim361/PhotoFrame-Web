import type { Photo } from './photos';
type Snapshot = { photos: Photo[]; selected: string };
export type Session = Snapshot & { back: Snapshot[]; forward: Snapshot[] };
type Action =
  | { type: 'add'; photos: Photo[] }
  | { type: 'remove'; id: string; fallback: Photo }
  | { type: 'select'; id: string }
  | { type: 'patch'; id: string; patch: Partial<Photo['edit']> }
  | { type: 'batch'; photos: Photo[] }
  | { type: 'undo' | 'redo' };

export function session(photos: Photo[], selected = photos[0].id): Session {
  return { photos, selected, back: [], forward: [] };
}

// Object URLs remain usable until no reachable version can display that photo.
export function retainedPhotos(state: Session) {
  const kept = new Map<string,Photo>();
  for (const snapshot of [state,...state.back,...state.forward]) {
    for (const photo of snapshot.photos) if (!photo.sample) kept.set(photo.src,photo);
  }
  return kept;
}

// Keep only references to the photos and immutable edit objects. Never duplicate file bytes.
export function reduce(state: Session, action: Action): Session {
  const { photos, selected, back, forward } = state;
  const current = { photos, selected };
  switch (action.type) {
    case 'add': {
      if (!action.photos.length) return state;
      // Import is not an edit. Rebase both stacks so undo never loses a newly opened file.
      const append = (snapshot: Snapshot): Snapshot => ({
        photos: [...snapshot.photos.filter(p => !p.sample), ...action.photos],
        selected: snapshot.photos.some(p => !p.sample && p.id === snapshot.selected) ? snapshot.selected : action.photos[0].id,
      });
      if (photos[0].sample && !back.some(s => s.photos.some(p => !p.sample))) return session(action.photos);
      const real = (s: Snapshot) => !s.photos[0].sample;
      return { ...append(current), selected: action.photos[0].id, back: back.filter(real).map(append), forward: forward.filter(real).map(append) };
    }
    case 'remove': {
      const index = photos.findIndex(p => !p.sample && p.id === action.id);
      if (index < 0) return state;
      const rest = photos.filter(p => p.id !== action.id);
      const next = action.id === selected ? rest[Math.min(index,rest.length-1)]?.id ?? action.fallback.id : selected;
      return { photos: rest.length ? rest : [action.fallback], selected: next, back: [...back.slice(-49), current], forward: [] };
    }
    case 'select': return { ...state, selected: action.id };
    case 'undo':
    case 'redo': {
      const undo = action.type === 'undo';
      const stack = undo ? back : forward;
      const target = stack.at(-1);
      if (!target) return state;
      // A removed photo may not exist on the other side of the history boundary.
      const inverse = { photos, selected: photos.some(p => p.id === target.selected) ? target.selected : selected };
      return { ...target, back: undo ? back.slice(0,-1) : [...back,inverse],
        forward: undo ? [...forward,inverse] : forward.slice(0,-1) };
    }
    case 'batch':
    case 'patch': {
      const changed = action.type === 'batch' ? action.photos : photos.map(photo => photo.id !== action.id
        ? photo : { ...photo, edit: { ...photo.edit, ...action.patch } });
      if (!changed.some((photo, i) => photo !== photos[i] && JSON.stringify(photo.edit) !== JSON.stringify(photos[i].edit))) return state;
      return { photos: changed, selected, back: [...back.slice(-49), current], forward: [] };
    }
  }
}
