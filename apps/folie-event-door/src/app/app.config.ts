import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  type ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideFoldCommonLabels, provideFoldIcons } from 'fold-ng';

import { takeArrival } from './data/arrival';
import { Door } from './data/door';
import { IndexedDbDoorStore } from './data/indexed-db-door-store';
import { AppVersion } from './device/app-version';
import { DOOR_ICONS } from './device/door-icons';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideFoldCommonLabels({
      optional: 'facultatif',
      info: 'En savoir plus',
      clear: 'Effacer',
      loading: 'Chargement…',
    }),
    provideFoldIcons(DOOR_ICONS),
    provideHttpClient(withFetch()),
    provideAppInitializer(() => {
      // Sans attendre : l'écran dit « ouverture » pendant ce temps.
      const door = inject(Door);
      const arrival = takeArrival(window);
      void door
        .start(() => IndexedDbDoorStore.open())
        .then(() => (arrival === null ? undefined : door.arrive(arrival)));
      void inject(AppVersion).start();
    }),
  ],
};
