import type {
  DayOrderMixRow,
  DayOrderMixView,
  OrderAudienceCounts,
} from "@lfd/backoffice-contracts";

import type { DayOrderMixEntry } from "../ports/day-order-mix.reader.js";

const EMPTY: OrderAudienceCounts = { pro: 0, public: 0, unknown: 0, total: 0 };

function counted(counts: OrderAudienceCounts, entry: DayOrderMixEntry): OrderAudienceCounts {
  return {
    pro: counts.pro + (entry.clientele === "pro" ? 1 : 0),
    public: counts.public + (entry.clientele === "public" ? 1 : 0),
    unknown: counts.unknown + (entry.clientele === null ? 1 : 0),
    total: counts.total + 1,
  };
}

/**
 * La clé d'un point : le site quand le snapshot le porte, sinon le nom. Deux
 * commandes du même site au nom changé entre-temps restent une ligne.
 */
function pickupKey(entry: DayOrderMixEntry): string {
  return entry.siteId !== null ? `site:${entry.siteId}` : `label:${entry.pickupLabel ?? ""}`;
}

/**
 * **Le tableau du jour** : une ligne par point de retrait, triées par nom,
 * puis la livraison, toujours présente — un zéro de livraison est une
 * information, une ligne absente n'en est pas une.
 */
export function dayOrderMixOf(day: string, entries: readonly DayOrderMixEntry[]): DayOrderMixView {
  const pickups = new Map<
    string,
    { siteId: string | null; label: string | null; counts: OrderAudienceCounts }
  >();
  let delivery = EMPTY;
  let total = EMPTY;
  for (const entry of entries) {
    total = counted(total, entry);
    if (entry.method === "delivery") {
      delivery = counted(delivery, entry);
      continue;
    }
    const key = pickupKey(entry);
    const current = pickups.get(key) ?? {
      siteId: entry.siteId,
      label: entry.pickupLabel,
      counts: EMPTY,
    };
    pickups.set(key, {
      ...current,
      label: current.label ?? entry.pickupLabel,
      counts: counted(current.counts, entry),
    });
  }
  const pickupRows: DayOrderMixRow[] = [...pickups.values()]
    .sort((a, b) => (a.label ?? "").localeCompare(b.label ?? "", "fr"))
    .map((row) => ({ kind: "pickup", siteId: row.siteId, label: row.label, counts: row.counts }));
  return { date: day, rows: [...pickupRows, { kind: "delivery", counts: delivery }], total };
}
