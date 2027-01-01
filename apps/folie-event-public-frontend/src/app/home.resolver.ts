import { inject, makeStateKey, REQUEST_CONTEXT, TransferState } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import type { ResolveFn } from '@angular/router';

import type { HomeReading, RenderContext } from './event.views';

const READING = makeStateKey<HomeReading>('home-reading');
const ABOUT = 'Les prochaines soirées, et tes billets sans compte à créer.';

/** Les soirées lues par le Worker, reprises du HTML par le navigateur. */
export const homeResolver: ResolveFn<HomeReading> = () => {
  const state = inject(TransferState);
  const context = inject(REQUEST_CONTEXT, { optional: true }) as RenderContext | null;
  const meta = inject(Meta);
  if (context === null) {
    return state.get(READING, { kind: 'unreadable' });
  }
  const { reading } = context;
  const home: HomeReading = reading?.kind === 'programme' ? reading : { kind: 'unreadable' };
  state.set(READING, home);
  meta.updateTag({ name: 'description', content: ABOUT });
  meta.updateTag({ property: 'og:title', content: 'Folie Events' });
  meta.updateTag({ property: 'og:description', content: ABOUT });
  return home;
};
