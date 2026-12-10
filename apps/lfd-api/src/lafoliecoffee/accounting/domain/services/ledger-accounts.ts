/**
 * Les comptes de l'export comptable (journal VE3), décidés par Hugo le
 * 2026-12-04 avec le cabinet.
 *
 * Deux constantes parce que deux propriétaires : la TVA collectée et le
 * journal sont une règle de la SOCIÉTÉ, les comptes de produit et le compte
 * client sont ceux de l'APPLICATION. Le jour où une seconde application émet
 * sous la même entité, la première passe à `legal-entities` et la seconde
 * reste ici.
 *
 * Rien ne les aligne sur les taux du référentiel : un taux absent refuse
 * l'export, il ne prend jamais un compte par défaut.
 */

/** Un taux de TVA, en pourcentage tel qu'écrit sur la pièce (`20`, `10`, `5.5`). */
export interface RateAccount {
  readonly ratePercent: number;
  readonly account: string;
}

/** Les comptes de la société émettrice : le journal et la TVA collectée par taux. */
export const ENTITY_VAT_ACCOUNTS = {
  journal: "VE3",
  vatByRate: [
    { ratePercent: 20, account: "445700" },
    { ratePercent: 10, account: "445701" },
    { ratePercent: 5.5, account: "445702" },
  ],
} as const satisfies {
  readonly journal: string;
  readonly vatByRate: readonly RateAccount[];
};

/**
 * Les comptes de La Folie Coffee (BTOB - ventes PF) : un compte client unique,
 * la raison sociale au libellé pour que le cabinet ventile ; la livraison dans
 * le compte de produit de son taux.
 */
export const LFC_BTOB_SALES_ACCOUNTS = {
  customer: "CLFCBTOB",
  salesByRate: [
    { ratePercent: 20, account: "701400" },
    { ratePercent: 10, account: "701401" },
    { ratePercent: 5.5, account: "701402" },
  ],
} as const satisfies {
  readonly customer: string;
  readonly salesByRate: readonly RateAccount[];
};

/** Le compte d'un taux, ou `null` s'il n'en a pas. */
export function accountForRate(table: readonly RateAccount[], ratePercent: number): string | null {
  return table.find((entry) => entry.ratePercent === ratePercent)?.account ?? null;
}
