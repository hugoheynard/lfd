import type { Routes } from "@angular/router";

import { publishedEventResolver } from "./published-event.resolver";

export const routes: Routes = [
  {
    path: "evenements/:slug",
    resolve: { event: publishedEventResolver },
    loadComponent: () => import("./event-page/event-page").then((m) => m.EventPage),
  },
  {
    path: "**",
    loadComponent: () => import("./missing-page/missing-page").then((m) => m.MissingPage),
  },
];
