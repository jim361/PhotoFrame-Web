import type { Photo } from '../photos';
import { hasCaptureValues, missingCaptureValues, patchCaptureValues } from './captureValues.ts';
import type { CaptureValues, CaptureVisibility } from './captureValues';

export function groupCaptureBatchPhotos(photos: readonly Photo[], filmName?: string) {
  const groups = {
    same: [] as Photo[],
    unrecorded: [] as Photo[],
    different: [] as Photo[],
    cleared: [] as Photo[],
  };
  const referenceFilm = filmName?.trim();
  for (const photo of photos) {
    const recordedFilm = photo.edit.filmName;
    if (recordedFilm === undefined) groups.unrecorded.push(photo);
    else if (!recordedFilm.trim()) groups.cleared.push(photo);
    else if (recordedFilm.trim() === referenceFilm) groups.same.push(photo);
    else groups.different.push(photo);
  }
  return groups;
}

export function captureBatchChangeCount(photos: readonly Photo[], values: CaptureValues, show: boolean | CaptureVisibility, fillMissing: boolean) {
  if (!hasCaptureValues(values)) return 0;
  return photos.reduce((count, { edit, metadata }) => {
    const changes = fillMissing ? missingCaptureValues(edit, metadata, values) : values;
    if (!hasCaptureValues(changes)) return count;
    const patch = patchCaptureValues(edit, changes, show);
    // Match applyCaptureBatch's persisted-edit comparison without creating history.
    return count + Number(JSON.stringify({ ...edit, ...patch }) !== JSON.stringify(edit));
  }, 0);
}
