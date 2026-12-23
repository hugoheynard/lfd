import { inject, makeStateKey, REQUEST_CONTEXT, TransferState } from '@angular/core';
import type { ResolveFn } from '@angular/router';

import type { EventReading, RenderContext } from './event.views';

/**
 * Une clé sans l'adresse : une page HTML ne porte qu'une lecture, et la page
 * « introuvable » est la même pour toutes les adresses.
 */
const READING = makeStateKey<EventReading>('event-reading');

/** La lecture faite par le Worker, reprise du HTML par le navigateur. */
export const publishedEventResolver: ResolveFn<EventReading> = () => {
  const state = inject(TransferState);
  const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext | null;
  if (context === null) {
    return state.get(READING, { kind: 'unreadable' });
  }
  const reading = context.reading ?? { kind: 'missing' };
  state.set(READING, reading);
  return reading;
};
