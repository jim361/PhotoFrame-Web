import { useState } from 'react';
import type { Photo } from './photos';

function normalize(value: string) {
  return value.trim().toLocaleLowerCase().normalize('NFC');
}

export function usePhotoSearch(photos: Photo[]) {
  const [query, setQuery] = useState('');
  const search = normalize(query);
  const shown = photos.map((photo, index) => ({ photo, index }))
    .filter(({ photo }) => !search || normalize(photo.name).includes(search));
  return { query, setQuery, search, shown, shownIds: shown.map(({ photo }) => photo.id) };
}
