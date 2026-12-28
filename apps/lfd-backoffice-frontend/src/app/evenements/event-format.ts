import {
  EVENT_FUNCTION_SHEET_MAX_BYTES,
  type EventFulfillmentView,
  type EventSupplierKind,
} from '@lfd/backoffice-contracts';

/** Le nom des applications qu'un événement concerne. */
const APPLICATION_LABELS: Readonly<Record<string, string>> = {
  lafoliecoffee: 'La Folie Coffee',
};

/** La nature d'un fournisseur, en mots. */
export const SUPPLIER_KIND_LABELS: Readonly<Record<EventSupplierKind, string>> = {
  workshop: 'Atelier, les produits du catalogue',
  external: 'Autre entité',
};

/** Ce qu'effacer un client sans compte emporte avec lui ; les bons restent, sans la personne. */
export const CONTACT_ERASURE_NOTICE =
  'L’adresse des livraisons est effacée aussi. Les bons de commande déjà émis restent, sans ces informations. Rien ne se retrouvera.';

/** Une livraison dont l'adresse est partie avec le client sans compte : elle est à ressaisir. */
export function addressErased(fulfillment: EventFulfillmentView): boolean {
  return fulfillment.method === 'delivery' && fulfillment.address === null;
}

/** Les applications, nommées ; une valeur inconnue s'affiche telle quelle. */
export function applicationsLabel(applications: readonly string[]): string {
  return applications
    .map((application) => APPLICATION_LABELS[application] ?? application)
    .join(', ');
}

/** `AAAA-MM-JJ` → « samedi 12 décembre 2026 ». Un jour du calendrier, sans fuseau. */
export function eventDayLabel(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** Un jour seul, ou « Du … au … » ; un serveur d'avant n'envoie pas de dernier jour. */
export function eventPeriodLabel(event: {
  readonly date: string;
  readonly endDate?: string | undefined;
}): string {
  const end = event.endDate ?? event.date;
  return end === event.date
    ? eventDayLabel(event.date)
    : `Du ${eventDayLabel(event.date)} au ${eventDayLabel(end)}`;
}

/** Les jours de l'événement, un par un, bornes comprises. */
export function eventDays(start: string, end: string): readonly string[] {
  const days: string[] = [];
  for (let day = start; day <= end; day = plusDays(day, 1)) {
    days.push(day);
  }
  return days;
}

/**
 * Le dernier jour, quand le premier passe de `from` à `to` : la durée est
 * gardée. Une date vidée en cours de frappe ne bouge rien.
 */
export function movedEnd(end: string, from: string, to: string): string {
  return end === '' || from === '' || to === '' ? end : plusDays(end, daysBetween(from, to));
}

const MS_PER_DAY = 86_400_000;

function plusDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * MS_PER_DAY).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY;
}

/** ISO 8601 → « 24/11/2026 14:05 », à l'heure de Paris. */
export function stampLabel(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso));
}

const BYTES_PER_KB = 1024;

/** Une taille lisible : « 312 Ko », « 4,2 Mo ». */
export function sizeLabel(bytes: number): string {
  const kb = bytes / BYTES_PER_KB;
  if (kb < BYTES_PER_KB) {
    return `${Math.max(1, Math.round(kb))} Ko`;
  }
  return `${(kb / BYTES_PER_KB).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

const PDF_TYPE = 'application/pdf';
const PDF_EXTENSION = /\.pdf$/iu;

/**
 * Le refus de l'écran avant l'envoi, ou `null` si la fiche peut partir. Le
 * serveur juge en dernier (il lit l'en-tête du fichier) ; l'écran évite
 * seulement d'envoyer 20 Mo pour se les voir refuser.
 */
export function sheetRefusal(file: File): string | null {
  const isPdf = file.type === PDF_TYPE || (file.type === '' && PDF_EXTENSION.test(file.name));
  if (!isPdf) {
    return 'Seul un PDF est accepté : exportez la fiche en PDF depuis Excel, puis déposez-la.';
  }
  if (file.size > EVENT_FUNCTION_SHEET_MAX_BYTES) {
    return `La fiche dépasse ${sizeLabel(EVENT_FUNCTION_SHEET_MAX_BYTES)} : allégez le PDF avant de le déposer.`;
  }
  return null;
}
