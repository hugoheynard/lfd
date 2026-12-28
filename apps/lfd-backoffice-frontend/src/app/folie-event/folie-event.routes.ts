import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';
import { pendingChangesGuard } from '../pim/catalogue/product-form/pending-changes.guard';

const PROGRAMME_READ = permissionGuard('folie_event_programme:read');
const PROGRAMME_WRITE = permissionGuard('folie_event_programme:write');
const REFUNDS_READ = permissionGuard('folie_event_refunds:read');
const SETTINGS_READ = permissionGuard('folie_event_settings:read');
const SEATING_READ = permissionGuard('seating_plans:read');
const SEATING_WRITE = permissionGuard('seating_plans:write');
const FISCAL_READ = permissionGuard('folie_event_fiscal:read');
const LEGAL_READ = permissionGuard('folie_event_legal:read');
const KEYS_READ = permissionGuard('folie_event_keys:read');

/**
 * Les routes de l'espace **Folie Events** — la billetterie
 * (`documentation/folie-event/plan-e1.md`). À ne pas confondre avec
 * `/evenements`, les journées d'événement du café.
 *
 * Chaque écran ne montre que les sociétés que la personne gère : c'est le
 * serveur qui le tient. Toutes les vues sont paresseuses, ce fichier aussi.
 */
export const folieEventRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [PROGRAMME_READ],
    title: 'La semaine — Folie Events',
    loadComponent: () => import('./dashboard-page/dashboard-page').then((m) => m.DashboardPage),
  },
  {
    path: 'evenements',
    canActivate: [PROGRAMME_READ],
    title: 'Événements — Folie Events',
    loadComponent: () =>
      import('./ticketed-events-page/ticketed-events-page').then((m) => m.TicketedEventsPage),
  },
  {
    path: 'evenements/:id',
    canActivate: [PROGRAMME_READ],
    title: 'Événement — Folie Events',
    loadComponent: () =>
      import('./ticketed-event-page/ticketed-event-page').then((m) => m.TicketedEventPage),
  },
  {
    path: 'evenements/:id/bilan',
    canActivate: [PROGRAMME_READ],
    title: 'Bilan — Folie Events',
    loadComponent: () =>
      import('./event-report-page/event-report-page').then((m) => m.EventReportPage),
  },
  {
    path: 'evenements/:id/vente',
    canActivate: [PROGRAMME_READ],
    title: 'Vente — Folie Events',
    loadComponent: () => import('./event-sale-page/event-sale-page').then((m) => m.EventSalePage),
  },
  {
    path: 'evenements/:id/remboursements',
    canActivate: [REFUNDS_READ],
    title: 'Remboursements — Folie Events',
    loadComponent: () =>
      import('./event-refunds-page/event-refunds-page').then((m) => m.EventRefundsPage),
  },
  {
    path: 'evenements/:id/seances/:sessionId/plan-de-table',
    canActivate: [SEATING_READ],
    // Un réglage de table non enregistré retient la sortie une fois.
    canDeactivate: [pendingChangesGuard],
    title: 'Plan de table — Folie Events',
    loadComponent: () =>
      import('./seating-plan-page/seating-plan-page').then((m) => m.SeatingPlanPage),
  },
  {
    path: 'evenements/:id/seances/:sessionId/fiche-de-service',
    canActivate: [SEATING_READ],
    title: 'Fiche de service — Folie Events',
    loadComponent: () =>
      import('./seating-service-page/seating-service-page').then((m) => m.SeatingServicePage),
  },
  {
    path: 'rendez-vous',
    canActivate: [PROGRAMME_READ],
    title: 'Événements récurrents — Folie Events',
    loadComponent: () =>
      import('./recurring-events-page/recurring-events-page').then((m) => m.RecurringEventsPage),
  },
  {
    path: 'rendez-vous/nouveau',
    canActivate: [PROGRAMME_WRITE],
    title: 'Nouvel événement récurrent — Folie Events',
    loadComponent: () =>
      import('./recurring-create-page/recurring-create-page').then((m) => m.RecurringCreatePage),
  },
  {
    path: 'rendez-vous/:id',
    canActivate: [PROGRAMME_READ],
    title: 'Événement récurrent — Folie Events',
    loadComponent: () =>
      import('./recurring-calendar-page/recurring-calendar-page').then(
        (m) => m.RecurringCalendarPage,
      ),
  },
  {
    path: 'rendez-vous/:id/modifier',
    canActivate: [PROGRAMME_WRITE],
    title: 'Modifier un événement récurrent — Folie Events',
    loadComponent: () =>
      import('./recurring-change-page/recurring-change-page').then((m) => m.RecurringChangePage),
  },
  {
    path: 'lieux',
    canActivate: [PROGRAMME_READ],
    title: 'Lieux — Folie Events',
    loadComponent: () => import('./venues-page/venues-page').then((m) => m.VenuesPage),
  },
  {
    path: 'lieux/nouveau',
    canActivate: [PROGRAMME_WRITE],
    canDeactivate: [pendingChangesGuard],
    title: 'Nouveau lieu — Folie Events',
    loadComponent: () => import('./venue-page/venue-page').then((m) => m.VenuePage),
  },
  {
    path: 'lieux/:id',
    canActivate: [PROGRAMME_READ],
    canDeactivate: [pendingChangesGuard],
    title: 'Lieu — Folie Events',
    loadComponent: () => import('./venue-page/venue-page').then((m) => m.VenuePage),
  },
  {
    path: 'lieux/:id/tables',
    canActivate: [SEATING_READ],
    title: 'Bibliothèque de tables — Folie Events',
    loadComponent: () =>
      import('./seating-table-models-page/seating-table-models-page').then(
        (m) => m.SeatingTableModelsPage,
      ),
  },
  {
    path: 'lieux/:id/salles',
    canActivate: [SEATING_READ],
    title: 'Espaces — Folie Events',
    loadComponent: () =>
      import('./seating-rooms-page/seating-rooms-page').then((m) => m.SeatingRoomsPage),
  },
  {
    path: 'lieux/:id/salles/nouvelle',
    canActivate: [SEATING_WRITE],
    canDeactivate: [pendingChangesGuard],
    title: 'Nouvel espace — Folie Events',
    loadComponent: () =>
      import('./seating-room-page/seating-room-page').then((m) => m.SeatingRoomPage),
  },
  {
    path: 'lieux/:id/salles/:roomId',
    canActivate: [SEATING_READ],
    canDeactivate: [pendingChangesGuard],
    title: 'Espace — Folie Events',
    loadComponent: () =>
      import('./seating-room-page/seating-room-page').then((m) => m.SeatingRoomPage),
  },
  {
    path: 'lieux/:id/salles/:roomId/mises-en-place/nouvelle',
    canActivate: [SEATING_WRITE],
    canDeactivate: [pendingChangesGuard],
    title: 'Nouvelle mise en place — Folie Events',
    loadComponent: () =>
      import('./seating-setup-page/seating-setup-page').then((m) => m.SeatingSetupPage),
  },
  {
    path: 'lieux/:id/salles/:roomId/mises-en-place/:setupId',
    canActivate: [SEATING_READ],
    canDeactivate: [pendingChangesGuard],
    title: 'Mise en place — Folie Events',
    loadComponent: () =>
      import('./seating-setup-page/seating-setup-page').then((m) => m.SeatingSetupPage),
  },
  {
    path: 'themes',
    canActivate: [PROGRAMME_READ],
    title: 'Thèmes — Folie Events',
    loadComponent: () => import('./themes-page/themes-page').then((m) => m.ThemesPage),
  },
  {
    path: 'societes',
    canActivate: [SETTINGS_READ],
    title: 'Sociétés gérées — Folie Events',
    loadComponent: () =>
      import('./company-access-page/company-access-page').then((m) => m.CompanyAccessPage),
  },
  {
    path: 'legal',
    canActivate: [LEGAL_READ],
    title: 'Textes légaux — Folie Events',
    loadComponent: () =>
      import('./legal-texts-page/legal-texts-page').then((m) => m.LegalTextsPage),
  },
  {
    path: 'legal/cgv/:companyId',
    canActivate: [LEGAL_READ],
    canDeactivate: [pendingChangesGuard],
    title: 'CGV — Folie Events',
    loadComponent: () => import('./legal-text-page/legal-text-page').then((m) => m.LegalTextPage),
  },
  {
    path: 'legal/site/:kind',
    canActivate: [LEGAL_READ],
    canDeactivate: [pendingChangesGuard],
    title: 'Texte légal — Folie Events',
    loadComponent: () => import('./legal-text-page/legal-text-page').then((m) => m.LegalTextPage),
  },
  {
    path: 'cles',
    canActivate: [KEYS_READ],
    title: 'Clés des billets — Folie Events',
    loadComponent: () =>
      import('./ticketing-keys-page/ticketing-keys-page').then((m) => m.TicketingKeysPage),
  },
  {
    // `?societe= arrive dans l'`input()` du même nom.
    path: 'journal',
    canActivate: [FISCAL_READ],
    title: 'Journal des ventes — Folie Events',
    loadComponent: () => import('./journal-page/journal-page').then((m) => m.JournalPage),
  },
];
