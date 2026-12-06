import type { NewAccountGap, NewAccountReadinessView } from "@lfd/backoffice-contracts";

import type { SalesSheet } from "./sales-oversight.js";
import type { ParisDay } from "./sales-today.js";

const within = (at: Date | null, day: ParisDay): boolean =>
  at !== null && at >= day.start && at < day.end;

/**
 * Comment la fiche est entrée aujourd'hui : activée prime sur créée (une
 * fiche créée et activée le même jour se dit activée), `null` si ni l'un ni
 * l'autre.
 */
export function enteredOn(sheet: SalesSheet, day: ParisDay): "created" | "activated" | null {
  if (within(sheet.facts.milestones.activatedAt, day)) return "activated";
  return within(sheet.facts.createdAt, day) ? "created" : null;
}

/**
 * **Ce qui manque pour commander demain**, dans l'ordre où on le règle :
 * activer, faire entrer le client, une adresse (ou le retrait), le
 * prélèvement s'il en dépend, puis le tarif. Lu sur les étapes de la fiche
 * que le Suivi commercial affiche : une seule définition de « fait ».
 */
export function gapsOf(sheet: SalesSheet, hasMercuriale: boolean): readonly NewAccountGap[] {
  const { steps } = sheet;
  return [
    ...(steps.activated ? [] : (["not_activated"] as const)),
    ...(steps.login ? [] : (["no_login"] as const)),
    ...(steps.delivery === "missing" ? (["no_delivery"] as const) : []),
    ...(steps.debitReady === "ready" || steps.debitReady === "not_applicable"
      ? []
      : (["debit_not_ready"] as const)),
    ...(hasMercuriale ? [] : (["no_mercuriale"] as const)),
  ];
}

/** Les fiches entrées aujourd'hui, celles à qui il manque quelque chose d'abord. */
export function newAccountsReadinessOf(
  sheets: readonly SalesSheet[],
  day: ParisDay,
  withMercuriale: ReadonlySet<string>,
): readonly NewAccountReadinessView[] {
  return sheets
    .flatMap((sheet) => {
      const entered = enteredOn(sheet, day);
      if (entered === null) return [];
      const { companyId, reference, name } = sheet.facts;
      return [
        { companyId, reference, name, entered, gaps: gapsOf(sheet, withMercuriale.has(companyId)) },
      ];
    })
    .sort((a, b) => b.gaps.length - a.gaps.length || a.name.localeCompare(b.name, "fr"));
}
