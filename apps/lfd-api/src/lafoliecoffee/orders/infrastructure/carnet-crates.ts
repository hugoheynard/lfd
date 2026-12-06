import type { SheetCrate } from "../../../production/channels/commerce/index.js";

/** Les colonnes de la récupération de contenant, telles que l'adresse les porte. */
export interface CrateColumns {
  readonly cratePickupMode: string | null;
  readonly cratePickupTime: string | null;
  readonly cratePickupEnd: string | null;
  readonly cratePickupDay: string | null;
}

/** Une adresse du carnet qui porte une récupération de contenant. */
export interface CarnetCrateRow extends CrateColumns {
  readonly companyId: string;
  readonly ligne1: string;
  readonly codePostal: string;
  readonly ville: string;
}

/** Les lignes postales d'une livraison, telles que la commande les a recopiées. */
export interface PostalLines {
  readonly ligne1: string;
  readonly codePostal: string;
  readonly ville: string;
}

/**
 * **Les récupérations de contenant du carnet, retrouvées par l'adresse
 * postale** — pour les livraisons que rien ne rattache à une adresse du
 * carnet : les commandes passées sans personne (panier récurrent, colonne
 * planifiée) recopient l'adresse sans garder son identifiant
 * (`unattended-order-placement.ts`, vérifié le 2026-12-06).
 *
 * La clé est la société et ses lignes postales, sans casse ni espaces de
 * bord. Deux adresses du même carnet aux mêmes lignes rendent la clé
 * **ambiguë** : aucune consigne plutôt qu'une devinée.
 */
export class CarnetCrates {
  private readonly byKey = new Map<string, CrateColumns | null>();

  constructor(rows: readonly CarnetCrateRow[]) {
    for (const row of rows) {
      const key = keyOf(row.companyId, row);
      this.byKey.set(key, this.byKey.has(key) ? null : row);
    }
  }

  /** La consigne de l'adresse de cette société à ces lignes ; `null` : aucune, ou ambiguë. */
  of(companyId: string, lines: PostalLines): CrateColumns | null {
    return this.byKey.get(keyOf(companyId, lines)) ?? null;
  }
}

/** Aucun carnet : une commande sans adresse rattachée ne porte rien. */
export const NO_CARNET_CRATES = new CarnetCrates([]);

function keyOf(companyId: string, lines: PostalLines): string {
  const clean = (value: string): string => value.trim().toLocaleLowerCase("fr-FR");
  return [companyId, clean(lines.ligne1), clean(lines.codePostal), clean(lines.ville)].join(
    "\u0000",
  );
}

/**
 * Les colonnes, ensemble ou rien (CHECK `addresses_crate_pickup_shape`) ; un
 * mode absent est une heure fixe.
 */
export function sheetCrateOf(columns: CrateColumns | null): SheetCrate | null {
  const time = columns?.cratePickupTime ?? null;
  const day = columns?.cratePickupDay ?? null;
  if (columns === null || time === null || day === null) {
    return null;
  }
  const mode = columns.cratePickupMode;
  return {
    mode: mode === "slot" || mode === "deadline" ? mode : "fixed",
    pickupTime: time,
    pickupEnd: columns.cratePickupEnd,
    pickupDay: day === "next_day" ? "next_day" : "same_day",
  };
}
