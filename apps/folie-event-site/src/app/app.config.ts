import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from "@angular/core";
import { provideHttpClient, withFetch } from "@angular/common/http";
import { provideClientHydration, withEventReplay } from "@angular/platform-browser";
import { provideRouter, withComponentInputBinding } from "@angular/router";
import { provideFoldCommonLabels } from "fold-ng";

import { routes } from "./app.routes";

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideFoldCommonLabels({
      optional: "facultatif",
      info: "En savoir plus",
      clear: "Effacer",
      loading: "Chargement…",
    }),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    // Un appui donné avant l'hydratation est rejoué après : rien ne se perd.
    provideClientHydration(withEventReplay()),
  ],
};
