import type {
  ExpectedOrderView,
  OrderReminderRowView,
  OrderRemindersView,
} from '@lfd/backoffice-contracts';
import { COMPANY_ROLE_LABELS, type CompanyMemberRole } from '@lfd/contracts';

/** Les coupes de la liste, dans l'ordre où on la travaille. */
export const REMINDER_FILTERS = [
  'missing',
  'ordered',
  'never',
  'contacted',
  'converted',
  'all',
] as const;
export type ReminderFilter = (typeof REMINDER_FILTERS)[number];

/** Le client répond-il à cette coupe ? `today` est le jour du serveur. */
export function matchesFilter(
  row: OrderReminderRowView,
  filter: ReminderFilter,
  today: string,
): boolean {
  switch (filter) {
    case 'missing':
      return !servedForDay(row);
    case 'ordered':
      return servedForDay(row);
    case 'never':
      return !hasOrdered(row);
    case 'contacted':
      return contactedToday(row, today);
    case 'converted':
      return row.orderAfterContact !== null;
    case 'all':
      return true;
  }
}

/** Il a commandé, ou un de ses sous-comptes : un groupe commande souvent par eux seuls. */
export function hasOrdered(row: OrderReminderRowView): boolean {
  return row.lastOrderAt !== null || (row.subAccounts?.lastOrderAt ?? null) !== null;
}

/** Il a une commande pour le jour, en propre ou par un sous-compte : rien à relancer. */
export function servedForDay(row: OrderReminderRowView): boolean {
  return row.orderedForDay || servedBySubAccounts(row);
}

export function servedBySubAccounts(row: OrderReminderRowView): boolean {
  return !row.orderedForDay && (row.subAccounts?.orderedForDay ?? 0) > 0;
}

/**
 * « Masquer jamais commandé » retire ces clients des coupes, chiffres compris —
 * sauf de la leur, où l'on vient les chercher, et des contactés du jour : un
 * appel passé ne disparaît pas de la liste de qui l'a passé.
 */
export function keptWhenHidingNever(row: OrderReminderRowView, filter: ReminderFilter): boolean {
  return filter === 'never' || filter === 'contacted' || hasOrdered(row);
}

export function contactedToday(row: OrderReminderRowView, today: string): boolean {
  return row.lastContact?.day === today;
}

/** Sans accents ni casse : « épicerie » se trouve en tapant « epicerie ». */
function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function matchesSearch(row: OrderReminderRowView, search: string): boolean {
  const wanted = folded(search.trim());
  return (
    wanted === '' ||
    [row.name, row.reference, row.parent?.name ?? '', row.contactName, row.contactPhone].some(
      (text) => folded(text).includes(wanted),
    )
  );
}

const BY_NAME = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/** Par enseigne, chaque sous-compte juste après son principal. */
export function byGroup(a: OrderReminderRowView, b: OrderReminderRowView): number {
  return (
    BY_NAME.compare(a.parent?.name ?? a.name, b.parent?.name ?? b.name) ||
    BY_NAME.compare(a.parent?.id ?? a.companyId, b.parent?.id ?? b.companyId) ||
    Number(a.parent !== null) - Number(b.parent !== null) ||
    BY_NAME.compare(a.name, b.name)
  );
}

/**
 * « 37 commandes pour demain : 35 clients, 1 offerte » : la liste compte des clients,
 * Commandes compte des commandes. Ce qui n'a pas de ligne ici se dit à part.
 */
export function dayOrdersSentence(view: OrderRemindersView, dayName: string): string {
  const total = view.ordersForDay;
  if (total === 0) return `Aucune commande pour ${dayName}`;
  const clients = view.rows.filter((row) => row.orderedForDay).length;
  const offered = view.offeredOrdersForDay;
  const elsewhere = total - offered - view.rows.reduce((sum, row) => sum + row.ordersForDay, 0);
  const principals = view.rows.filter(servedBySubAccounts).length;
  const apart = [
    ...(principals === 1 ? ['1 compte principal par ses sous-comptes'] : []),
    ...(principals > 1 ? [`${principals} comptes principaux par leurs sous-comptes`] : []),
    ...(offered > 0 ? [counted(offered, 'offerte')] : []),
    ...(elsewhere > 0 ? [`${elsewhere} de particuliers ou de comptes fermés`] : []),
  ];
  const sentence = `${counted(total, 'commande')} pour ${dayName} : ${counted(clients, 'client')}`;
  return [sentence, ...apart].join(', ');
}

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count > 1 ? 's' : ''}`;
}

/** Le rôle en clair ; `null` manque sur la fiche, et se dit. */
export function contactRoleLabel(role: CompanyMemberRole | null): string {
  return role === null ? 'Rôle à préciser' : COMPANY_ROLE_LABELS[role];
}

/** Qui a passé la commande qui suit le contact ; sans contact, l'écran ne le demande pas. */
export function orderedByLabel(row: OrderReminderRowView): string {
  const order = row.orderAfterContact;
  if (order !== null && order.subAccountsSince > 1) {
    return `Commandé par ${order.subAccountsSince} sous-comptes`;
  }
  if (order !== null && order.subAccountName !== null) {
    return `Commandé par son sous-compte ${order.subAccountName}`;
  }
  switch (row.orderAfterContact?.origin) {
    case 'self_service':
      return 'Commandé par le client';
    case 'back_office':
      return 'Commandé par l’équipe';
    case 'recurring':
      return 'Commandé par son panier récurrent';
    case undefined:
      return 'Pas de commande depuis';
  }
}

/** Ce que l'écran dit d'une commande attendue, et si elle demande un geste. */
export function expectedOrderBadge(order: ExpectedOrderView): {
  readonly label: string;
  readonly variant: 'info' | 'alert';
} {
  const name = order.source === 'basket' ? 'Récurrence' : 'Commande planifiée';
  switch (order.state) {
    case 'expected':
      return { label: `${name} prévue`, variant: 'info' };
    case 'incomplete':
      return { label: `${name} sans mode ni heure`, variant: 'alert' };
    case 'refused':
      return { label: `${name} refusée`, variant: 'alert' };
    case 'missed':
      return { label: `${name} manquée`, variant: 'alert' };
  }
}

const SHORT_DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const PARIS_DATE = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});
const PARIS_MOMENT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

/** `lun. 28 déc.` — un jour de service, sans heure. */
export function shortDay(day: string): string {
  return SHORT_DAY.format(new Date(`${day}T00:00:00.000Z`));
}

/** `27 déc. 2026` — l'instant, au calendrier de Paris. */
export function parisDate(instant: string): string {
  return PARIS_DATE.format(new Date(instant));
}

/** `27 déc., 14:05` — l'instant, à l'heure de Paris. */
export function parisMoment(instant: string): string {
  return PARIS_MOMENT.format(new Date(instant));
}
