import type {
  PointageClosuresView,
  PointageClosureView,
  PointageDayStatusView,
  PointageOrderView,
} from "@lfd/contracts";

/**
 * **La vue par jour, tirée de la vue par clôture** (`le-pointage-et-les-rattrapages.md`,
 * « La vue par jour »). Pur : les deux fonctions ne lisent rien.
 *
 * Un jour est le jour de réception d'un bon (`receivedOn`) ; un bon sans date
 * de réception n'est d'aucun jour (il vit dans « À constater »). Un bon est
 * pointé s'il porte un pointage vivant — un bon à écart ne l'est jamais.
 */

/** Les clôtures réduites aux bons reçus ce jour, comptes recalculés ; sans bon, elles sortent. */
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
      return {
        ...closure,
        groups,
        orderCount: sum(groups.map((group) => group.orderCount)),
        toPointCount: sum(groups.map((group) => group.toPointCount)),
        retainedCount: groups.filter((group) => group.verdict === "retained").length,
      };
    })
    .filter((closure) => closure.groups.length > 0);
}

/**
 * Les jours du mois `AAAA-MM` qui ont des bons, dans l'ordre, et leur
 * statut : `pointed` quand tous sont pointés, `to_point` sinon. Un bon lu
 * sous deux clôtures ne compte qu'une fois.
 */
export function daysOfMonth(
  view: PointageClosuresView,
  month: string,
): readonly PointageDayStatusView[] {
  const orders = new Map<string, PointageOrderView>();
  for (const closure of view.closures) {
    for (const group of closure.groups) {
      for (const order of group.orders ?? []) {
        if (order.receivedOn?.startsWith(`${month}-`) === true) {
          orders.set(order.orderId, order);
        }
      }
    }
  }
  const days = new Map<string, { orderCount: number; pointedCount: number }>();
  for (const order of orders.values()) {
    const day = order.receivedOn ?? "";
    const tally = days.get(day) ?? { orderCount: 0, pointedCount: 0 };
    days.set(day, {
      orderCount: tally.orderCount + 1,
      pointedCount: tally.pointedCount + (order.pointage === null ? 0 : 1),
    });
  }
  return [...days.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([day, tally]) => ({
      day,
      ...tally,
      status: tally.pointedCount === tally.orderCount ? "pointed" : "to_point",
    }));
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
