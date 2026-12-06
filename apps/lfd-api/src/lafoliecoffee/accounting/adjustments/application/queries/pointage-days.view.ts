import type {
  PointageClosuresView,
  PointageClosureView,
  PointageDayStatusView,
} from "@lfd/backoffice-contracts";

/**
 * **La vue par jour, tirée de la vue par clôture** (`le-pointage-et-les-rattrapages.md`,
 * « La vue par jour »). Pur : les deux fonctions ne lisent rien.
 *
 * Un jour est le jour de réception d'un bon (`receivedOn`) ; un bon sans date
 * de réception n'est d'aucun jour (il vit dans « À constater »). Un bon est
 * pointé s'il porte un pointage vivant — un bon à écart ne l'est jamais.
 */

/**
 * Les clôtures réduites aux bons et aux offertes reçus ce jour, comptes
 * recalculés (les offertes n'y entrent pas) ; sans l'un ni l'autre, elles sortent.
 */
export function closuresOfDay(
  closures: readonly PointageClosureView[],
  day: string,
): readonly PointageClosureView[] {
  return closures
    .map((closure) => {
      const groups = closure.groups
        .map((group) => {
          const orders = (group.orders ?? []).filter((order) => order.receivedOn === day);
          return {
            ...group,
            orders,
            orderCount: orders.length,
            toPointCount: orders.filter((order) => order.heldForPointage).length,
          };
        })
        .filter((group) => group.orders.length > 0);
      const { offered: all, ...frame } = closure;
      const offered = (all ?? []).filter((order) => order.receivedOn === day);
      return {
        ...frame,
        ...(offered.length > 0 ? { offered } : {}),
        groups,
        orderCount: sum(groups.map((group) => group.orderCount)),
        toPointCount: sum(groups.map((group) => group.toPointCount)),
        retainedCount: groups.filter((group) => group.verdict === "retained").length,
      };
    })
    .filter((closure) => closure.groups.length > 0 || (closure.offered?.length ?? 0) > 0);
}

/**
 * Les jours du mois `AAAA-MM` qui ont des bons, dans l'ordre, et leur
 * statut : `pointed` quand tous sont pointés, `to_point` sinon — en tout et
 * payeur par payeur. Un bon lu sous deux clôtures ne compte qu'une fois.
 */
export function daysOfMonth(
  view: PointageClosuresView,
  month: string,
): readonly PointageDayStatusView[] {
  const seen = new Set<string>();
  const days = new Map<string, Map<string, Tally>>();
  for (const closure of view.closures) {
    for (const group of closure.groups) {
      for (const order of group.orders ?? []) {
        const day = order.receivedOn;
        if (day?.startsWith(`${month}-`) !== true || seen.has(order.orderId)) {
          continue;
        }
        seen.add(order.orderId);
        const payers = days.get(day) ?? new Map<string, Tally>();
        days.set(day, payers);
        const tally = payers.get(group.payerCompanyId) ?? {
          payerCompanyId: group.payerCompanyId,
          payerName: group.payerName,
          payerTradeName: group.payerTradeName ?? null,
          orderCount: 0,
          pointedCount: 0,
        };
        payers.set(group.payerCompanyId, {
          ...tally,
          orderCount: tally.orderCount + 1,
          pointedCount: tally.pointedCount + (order.pointage === null ? 0 : 1),
        });
      }
    }
  }
  return [...days.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([day, byPayer]) => {
      const payers = [...byPayer.values()];
      const orderCount = sum(payers.map((payer) => payer.orderCount));
      const pointedCount = sum(payers.map((payer) => payer.pointedCount));
      return {
        day,
        orderCount,
        pointedCount,
        status: pointedCount === orderCount ? "pointed" : "to_point",
        payers,
      };
    });
}

type Tally = PointageDayStatusView["payers"][number];

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
