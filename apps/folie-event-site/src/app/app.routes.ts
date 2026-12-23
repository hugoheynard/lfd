import type { Routes } from '@angular/router';

import { publishedEventResolver } from './published-event.resolver';

export const routes: Routes = [
  {
    path: 'evenements/:slug',
    resolve: { event: publishedEventResolver },
    loadComponent: () => import('./event-page/event-page').then((m) => m.EventPage),
  },
  {
    path: 'achat',
    title: 'Votre achat — Folie Event',
    loadComponent: () => import('./checkout-page/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'billets',
    title: 'Mes billets — Folie Event',
    loadComponent: () => import('./tickets-page/tickets-page').then((m) => m.TicketsPage),
  },
  {
    path: 'billets/recevoir',
    title: 'On vous donne un billet — Folie Event',
    loadComponent: () =>
      import('./receive-ticket-page/receive-ticket-page').then((m) => m.ReceiveTicketPage),
  },
  {
    path: 'billets/retrouver',
    title: 'Retrouver mes billets — Folie Event',
    loadComponent: () =>
      import('./lost-tickets-page/lost-tickets-page').then((m) => m.LostTicketsPage),
  },
  {
    path: '**',
    loadComponent: () => import('./missing-page/missing-page').then((m) => m.MissingPage),
  },
];
