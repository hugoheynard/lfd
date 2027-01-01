import type { Routes } from '@angular/router';

import { homeResolver } from './home.resolver';
import { publishedEventResolver } from './published-event.resolver';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Folie Events',
    resolve: { programme: homeResolver },
    loadComponent: () => import('./home-page/home-page').then((m) => m.HomePage),
  },
  {
    path: 'evenements/:slug',
    resolve: { event: publishedEventResolver },
    loadComponent: () => import('./event-page/event-page').then((m) => m.EventPage),
  },
  {
    path: 'achat',
    title: 'Ton achat — Folie Events',
    loadComponent: () => import('./checkout-page/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'billets',
    title: 'Mes billets — Folie Events',
    loadComponent: () => import('./tickets-page/tickets-page').then((m) => m.TicketsPage),
  },
  {
    path: 'billets/recevoir',
    title: 'On te donne un billet — Folie Events',
    loadComponent: () =>
      import('./receive-ticket-page/receive-ticket-page').then((m) => m.ReceiveTicketPage),
  },
  {
    path: 'billets/invitation',
    title: 'Tu es invité — Folie Events',
    loadComponent: () =>
      import('./accept-invitation-page/accept-invitation-page').then((m) => m.AcceptInvitationPage),
  },
  {
    path: 'billets/retrouver',
    title: 'Retrouver mes billets — Folie Events',
    loadComponent: () =>
      import('./lost-tickets-page/lost-tickets-page').then((m) => m.LostTicketsPage),
  },
  {
    path: 'invitation',
    title: 'Une invitation — Folie Events',
    loadComponent: () => import('./invitation-page/invitation-page').then((m) => m.InvitationPage),
  },
  {
    path: 'convive',
    title: 'Ta soirée — Folie Events',
    loadComponent: () => import('./guest-page/guest-page').then((m) => m.GuestPage),
  },
  {
    path: 'cgu',
    title: 'Conditions générales d’utilisation — Folie Events',
    data: { kind: 'terms_of_use' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'confidentialite',
    title: 'Confidentialité — Folie Events',
    data: { kind: 'privacy' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: 'mentions-legales',
    title: 'Mentions légales — Folie Events',
    data: { kind: 'legal_notice' },
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    // Une version précise : les CGV qu'on accepte, ou qu'on a acceptées.
    path: 'textes/:versionId',
    title: 'Conditions — Folie Events',
    loadComponent: () => import('./legal-page/legal-page').then((m) => m.LegalPage),
  },
  {
    path: '**',
    loadComponent: () => import('./missing-page/missing-page').then((m) => m.MissingPage),
  },
];
