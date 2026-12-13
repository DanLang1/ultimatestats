import { withoutAdvancedPrivateNotes } from '@/lib/advancedTracking/gameNoteUtils';
import { requestUstatApiJson, sendUstatApiRequest } from '@/lib/api/ustatApi';

import type { ShowcaseGameMeta } from './showcaseTypes';
import type { SharedPayload } from './types';
import { validatePayload } from './validate';

export type ShowcasePayload = Extract<SharedPayload, { type: 'game' | 'advanced-game' }>;

/** Published showcase games, most imported first. */
export function fetchShowcaseList(): Promise<ShowcaseGameMeta[]> {
  return requestUstatApiJson<ShowcaseGameMeta[]>('/showcase');
}

export async function fetchShowcasePayload(id: string): Promise<ShowcasePayload> {
  const raw = await requestUstatApiJson<unknown>(`/showcase/${encodeURIComponent(id)}`);
  const result = validatePayload(raw);
  if (result.type !== 'game' && result.type !== 'advanced-game') {
    throw new Error('Expected a single game payload in showcase');
  }
  if (result.type === 'advanced-game') {
    return { ...result, includesNotes: false, data: withoutAdvancedPrivateNotes(result.data) };
  }
  return result;
}

/** Best-effort popularity count: a failed request never blocks or fails the import itself. */
export function incrementShowcaseImportCount(id: string): void {
  sendUstatApiRequest(`/showcase/${encodeURIComponent(id)}/imports`, { method: 'POST' }).catch(
    () => {},
  );
}
