import { inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import type { FolieEventPublicEventView } from '@lfd/folie-event-contracts';

import { formatMoment } from '../shared/format';

const SITE = 'https://folie-events.com';

/**
 * Le titre de l'onglet et l'aperçu d'un lien partagé. Ni prix ni places : ils
 * sont dans la page gardée. À appeler dans un contexte d'injection.
 */
export function eventHead(): (event: FolieEventPublicEventView) => void {
  const title = inject(Title);
  const meta = inject(Meta);
  return (event) => {
    const [first] = event.sessions;
    const about = [first && formatMoment(first.startsAt), event.venue?.name]
      .filter((part) => part !== undefined)
      .join(', ');
    title.setTitle(`${event.title.fr} — Folie Events`);
    meta.updateTag({ name: 'description', content: about });
    meta.updateTag({ property: 'og:title', content: event.title.fr });
    meta.updateTag({ property: 'og:description', content: about });
    meta.updateTag({ property: 'og:url', content: `${SITE}/evenements/${event.slug}` });
    if (event.posterUrl !== null) {
      meta.updateTag({ property: 'og:image', content: event.posterUrl });
    }
  };
}
