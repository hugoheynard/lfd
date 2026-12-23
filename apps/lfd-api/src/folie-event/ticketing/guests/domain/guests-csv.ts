import { instantToLocal } from "@lfd/contracts";

import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import type { PurchaseState } from "../../purchase/domain/purchase.js";
import type { Guest, GuestTicket } from "./ports/guest-list.reader.js";

/** L'en-tête de la liste des inscrits, un billet par ligne. */
export const GUESTS_CSV_HEADERS = [
  "Séance",
  "Tarif",
  "Billet",
  "État du billet",
  "Porteur",
  "E-mail du porteur",
  "Qui vient",
  "E-mail de qui vient",
  "Entré le",
  "Origine",
  "Pris par",
  "E-mail de qui l'a pris",
  "Pris le",
  "Commande",
  "Total de la commande",
] as const;

const ORIGINS: Readonly<Record<Guest["kind"], string>> = {
  registration: "Inscription",
  purchase: "Achat",
  offer: "Offert",
};

const PURCHASES: Readonly<Record<PurchaseState, string>> = {
  open: "En attente de paiement",
  paid: "Payée",
  paid_unfulfilled: "Payée sans billet",
  refunded_by_hand: "Remboursée à la main",
  refunded: "Remboursée",
};

/**
 * **Les inscrits d'un événement** en CSV, dans la forme des autres fichiers du
 * back-office (`platform/csv`), à l'heure de Paris. Un billet par ligne, annulés
 * compris ; une commande payée sans billet garde sa ligne, sinon elle
 * disparaîtrait du fichier. Personne rend l'en-tête seul.
 */
export function guestsCsv(guests: readonly Guest[]): string {
  const rows = guests.flatMap((guest) =>
    guest.tickets.length === 0
      ? [rowOf(guest, null)]
      : guest.tickets.map((ticket) => rowOf(guest, ticket)),
  );
  const lines = [GUESTS_CSV_HEADERS.map(csvQuoted).join(CSV_SEPARATOR), ...rows];
  return CSV_BOM + lines.join("\r\n") + "\r\n";
}

function rowOf(guest: Guest, ticket: GuestTicket | null): string {
  const holder = ticket === null ? null : (ticket.holder ?? guest);
  return [
    csvQuoted(ticket === null ? "" : parisMoment(ticket.startsAt)),
    csvQuoted(ticket?.ticketTypeName.fr ?? ""),
    csvQuoted(ticket?.code ?? ""),
    csvQuoted(ticket === null ? "" : stateOf(ticket)),
    csvQuoted(holder?.name ?? ""),
    csvQuoted(holder?.email ?? ""),
    csvQuoted(ticket?.attendee?.name ?? ""),
    csvQuoted(ticket?.attendee?.email ?? ""),
    csvQuoted(ticket?.enteredAt ? parisMoment(ticket.enteredAt) : ""),
    csvQuoted(ORIGINS[guest.kind]),
    csvQuoted(guest.name),
    csvQuoted(guest.email),
    csvQuoted(parisMoment(guest.at)),
    csvQuoted(guest.purchase === null ? "" : PURCHASES[guest.purchase.state]),
    guest.purchase === null ? "" : csvEuros(guest.purchase.totalCents),
  ].join(CSV_SEPARATOR);
}

/** Donné et revendu se disent : la place est toujours prise, par quelqu'un d'autre. */
function stateOf({ state, given, resold }: GuestTicket): string {
  if (given) {
    return "Donné";
  }
  if (resold) {
    return "Revendu";
  }
  return { valid: "Valide", used: "Entré", cancelled: "Annulé" }[state];
}

/** `02/12/2026 21:00`, à l'heure de Paris. */
function parisMoment(instant: Date): string {
  const { day, time } = instantToLocal(instant);
  const [year = "", month = "", date = ""] = day.split("-");
  return `${date}/${month}/${year} ${time}`;
}
