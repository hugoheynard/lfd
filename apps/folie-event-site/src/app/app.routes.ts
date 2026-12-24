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
    path: 'billets/invitation',
    title: 'Vous êtes invité — Folie Event',
    loadComponent: () =>
      import('./accept-invitation-page/accept-invitation-page').then((m) => m.AcceptInvitationPage),
  },
  {
    path: 'billets/retrouver',
    title: 'Retrouver mes billets — Folie Event',
    loadComponent: () =>
      import('./lost-tickets-page/lost-tickets-page').then((m) => m.LostTicketsPage),
  },
  {
    path: 'invitation',
    title: 'Une invitation — Folie Event',
    loadComponent: () => import('./invitation-page/invitation-page').then((m) => m.InvitationPage),
  },
  {
    path: 'convive',
    title: 'Votre soirée — Folie Event',
    loadComponent: () => import('./guest-page/guest-page').then((m) => m.GuestPage),
  },
  {
    path: 'cgu',
    title: 'Conditions générales d’utilisation — Folie Event',
    data: { kind: 'terms_of_use' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'confidentialite',
    title: 'Confidentialité — Folie Event',
    data: { kind: 'privacy' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'mentions-legales',
    title: 'Mentions légales — Folie Event',
    data: { kind: 'legal_notice' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    // Une version précise : les CGV qu'on accepte, ou qu'on a acceptées.
    path: 'textes/:versionId',
    title: 'Conditions — Folie Event',
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: '**',
    loadComponent: () => import('./missing-page/missing-page').then((m) => m.MissingPage),
  },
];
