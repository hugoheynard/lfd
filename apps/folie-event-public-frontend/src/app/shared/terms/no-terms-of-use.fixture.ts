import { signal } from '@angular/core';

import { TermsOfUse } from './terms-of-use';

/** Un site sans conditions d'utilisation publiées : rien à cocher, et rien à demander à l'API. */
export const NO_TERMS_OF_USE = {
  provide: TermsOfUse,
  useValue: {
    versionId: signal(null),
    known: signal(true),
    unreadable: signal(false),
    need: () => undefined,
    reload: () => undefined,
  },
};
