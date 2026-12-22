import { EXTERNAL_ORDER_NUMBER_LABELS, ORDER_ORIGIN_LABELS } from "@lfd/contracts";

import type { ProductionOrderSnapshot } from "../../../../day/index.js";

/**
 * **L'en-tête d'un bon du dossier, en phrases prêtes à poser** (E1b,
 * 2026-10-06) — qui, où, quand, et ce que le livreur doit savoir avant de
 * sonner. Les mêmes mentions, dans le même ordre, que la fiche de l'écran
 * (`lfd-backoffice-frontend/…/fiche-production/`, relue le 2026-10-06) : le
 * dossier envoyé est le même papier que l'impression.
 *
 * Fonction pure, sans mise en page : ce qui se dit est testé ici, ce qui se
 * dessine dans `day-dossier-pdf.ts`.
 *
 * 🔴 **Une commande figée avant le lot** (`sheetDetails: null`) garde le rendu
 * d'avant — l'étiquette, la destination en une ligne, l'échéance. Ce qu'elle
 * ne porte pas est OMIS, jamais écrit « undefined » ni deviné.
 */
export interface DossierSheetHead {
  /** L'enseigne, sinon la raison sociale (ou la personne). */
  readonly title: string;
  /**
   * « Réf. de commande donnée par le client : PO-… », sous notre numéro —
   * ce que le client citera au téléphone. `null` sans référence.
   */
  readonly externalOrderNumber: string | null;
  /** La raison sociale sous l'enseigne, quand les deux existent. */
  readonly subtitle: string | null;
  /** Le point nommé, puis l'adresse en lignes. */
  readonly where: readonly string[];
  /** L'heure convenue, ou « Sans heure convenue » — un blanc se lirait comme un oubli. */
  readonly when: string;
  /** Livraison seulement : qui appeler, ou « Aucun contact sur place ». */
  readonly contact: string | null;
  readonly signature: string | null;
  readonly origin: string | null;
  readonly note: string | null;
  /** La note de l'adresse figée sur la commande, `null` sans consignes : toujours imprimée. */
  readonly addressNote: string | null;
  /**
   * La procédure de livraison, une phrase par étape (« 1. Titre — texte »),
   * vide sans procédure. Le dossier ne l'imprime que si son réglage le demande.
   */
  readonly procedure: readonly string[];
}

const NO_TIME = "Sans heure convenue";
const NO_CONTACT = "Aucun contact sur place";
const SIGNATURE = "Signature exigée à la remise";
const HOLDER = "détenteur du compte";

/** Compose l'en-tête d'un bon. */
export function dossierSheetHeadOf(order: ProductionOrderSnapshot): DossierSheetHead {
  const details = order.sheetDetails;
  if (details === null) {
    return {
      title: order.customerLabel,
      externalOrderNumber: null,
      subtitle: null,
      where: order.destination === "" ? [] : [order.destination],
      when: order.dueAt === null ? NO_TIME : `Pour ${order.dueAt}`,
      contact: null,
      signature: null,
      origin: null,
      note: null,
      addressNote: null,
      procedure: [],
    };
  }
  const delivery = order.fulfillmentMethod === "delivery";
  const address = details.address;
  const addressLines =
    address === null
      ? []
      : [address.line1, address.line2, `${address.postalCode} ${address.city}`.trim()];
  return {
    title: details.tradeName === "" ? details.legalName : details.tradeName,
    externalOrderNumber: externalOrderNumberLine(details.externalOrderNumber),
    subtitle: details.tradeName === "" ? null : details.legalName,
    where: [details.pickupLabel ?? "", ...addressLines].filter((line) => line !== ""),
    when: details.window === null ? NO_TIME : windowLabel(details.window),
    contact: delivery ? contactLine(details.contact) : null,
    signature: delivery && details.signatureRequired ? SIGNATURE : null,
    origin: details.recurring ? ORDER_ORIGIN_LABELS.recurring : null,
    note: details.note === "" ? null : details.note,
    addressNote: details.addressNote.trim() === "" ? null : details.addressNote,
    procedure: details.procedure.map(procedureStepLine),
  };
}

/** « 1. Titre — texte » ; un titre ou un texte vide n'ajoute pas de tiret. */
function procedureStepLine(
  step: NonNullable<ProductionOrderSnapshot["sheetDetails"]>["procedure"][number],
  index: number,
): string {
  const words = [step.title.trim(), step.body.trim()].filter((part) => part !== "");
  return `${String(index + 1)}. ${words.join(" — ")}`;
}

/**
 * La référence du client dans les mots de l'équipe (Hugo, 2026-12-01) — le
 * fournil ne s'adresse pas au client. Le même texte sur la feuille d'une
 * commande et sur le bon du dossier.
 */
export function externalOrderNumberLine(externalOrderNumber: string | null): string | null {
  return externalOrderNumber === null
    ? null
    : `${EXTERNAL_ORDER_NUMBER_LABELS.team} : ${externalOrderNumber}`;
}

function contactLine(
  contact: NonNullable<ProductionOrderSnapshot["sheetDetails"]>["contact"],
): string {
  if (contact === null) {
    return NO_CONTACT;
  }
  const parts = [contact.name, contact.phone, contact.source === "holder" ? HOLDER : ""];
  return parts.filter((part) => part !== "").join(" · ");
}

/** « 8 h 00 – 10 h 00 », « avant 10 h 00 » sans début, « à 7 h 00 précises » — l'écriture du back-office. */
function windowLabel(window: { readonly start: string | null; readonly end: string }): string {
  if (window.start === window.end) {
    return `à ${timeLabel(window.end)} précises`;
  }
  return window.start === null
    ? `avant ${timeLabel(window.end)}`
    : `${timeLabel(window.start)} – ${timeLabel(window.end)}`;
}

/** « 8 h 30 » à partir de « 08:30 » ; une valeur illisible est rendue telle quelle. */
function timeLabel(time: string): string {
  const match = /^(\d{1,2}):(\d{2})/u.exec(time);
  return match === null ? time : `${String(Number(match[1]))} h ${match[2] ?? "00"}`;
}
