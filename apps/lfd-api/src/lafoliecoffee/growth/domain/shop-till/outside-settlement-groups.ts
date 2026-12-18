import {
  OUTSIDE_SETTLEMENT_MODES,
  type OutsideSettlementGroup,
  type OutsideSettlementMode,
} from "@lfd/backoffice-contracts";

import { shopTillOrdersRowsOf, type ShopTillOrderEntry } from "./shop-till-orders-report.js";

/**
 * Le nom d'une application, normalisé comme l'index unique de la liste
 * (`lower(btrim(name))`) : « Uber Eats » choisie dans la liste et « uber eats »
 * saisie en « Autre » sont la même application pour le rapport.
 */
function normalizedAppName(name: string | null): string {
  return (name ?? "").trim().toLowerCase();
}

/** La clé du groupe d'une commande : son mode, et pour une application, son nom normalisé. */
function groupKeyOf(entry: ShopTillOrderEntry): string {
  const mode: OutsideSettlementMode = entry.mode;
  switch (mode) {
    case "shop_till":
    case "shop_till_prepaid":
      return mode;
    case "third_party_app":
      return `${mode}|${normalizedAppName(entry.appName)}`;
    default: {
      const unknown: never = mode;
      return unknown;
    }
  }
}

/**
 * Le nom affiché d'un groupe d'application : la graphie la plus fréquente,
 * à égalité la première dans l'ordre alphabétique — stable d'une lecture à l'autre.
 */
function displayedAppNameOf(entries: readonly ShopTillOrderEntry[]): string | null {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.appName !== null) {
      const name = entry.appName.trim();
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return ranked[0]?.[0] ?? null;
}

function groupOf(entries: readonly ShopTillOrderEntry[]): OutsideSettlementGroup | null {
  const first = entries[0];
  if (first === undefined) {
    return null;
  }
  return {
    mode: first.mode,
    appName: first.mode === "third_party_app" ? displayedAppNameOf(entries) : null,
    rows: shopTillOrdersRowsOf(entries),
  };
}

/**
 * **Les commandes réglées hors système, ventilées par mode** — à la caisse au
 * retrait, prépayées à la caisse, puis une ligne par application tierce
 * (regroupée par nom normalisé, par ordre alphabétique). Chaque groupe porte
 * ses lignes par jour et par point. Un mode sans commande n'a pas de groupe.
 */
export function outsideSettlementGroupsOf(
  entries: readonly ShopTillOrderEntry[],
): readonly OutsideSettlementGroup[] {
  const byKey = new Map<string, ShopTillOrderEntry[]>();
  for (const entry of entries) {
    const key = groupKeyOf(entry);
    byKey.set(key, [...(byKey.get(key) ?? []), entry]);
  }
  const groups = [...byKey.values()].flatMap((group) => {
    const built = groupOf(group);
    return built === null ? [] : [built];
  });
  return groups.sort(
    (a, b) =>
      OUTSIDE_SETTLEMENT_MODES.indexOf(a.mode) - OUTSIDE_SETTLEMENT_MODES.indexOf(b.mode) ||
      (a.appName ?? "").localeCompare(b.appName ?? ""),
  );
}
