/**
 * E2E — **le budget d'opérations des lectures du pointage**
 * (`documentation/comptabilite/facturation/plan-pointage-rapide.md`, lot 0).
 *
 * Le jour, le mois, la vue par clôture et la fiche d'un payeur lisent tous le
 * tableau des clôtures. Chacun coûte un nombre d'appels ORM, l'unité que
 * Prisma Postgres facture et celle dans laquelle un N+1 se lit. Compter est
 * déterministe ; chronométrer en CI mesurerait la machine (cf.
 * `pricing-budget.e2e-spec.ts`).
 *
 * Deux thèses :
 *
 * 1. **Le coût ne suit pas le volume.** Six payeurs et leurs bons coûtent
 *    ce que coûtent deux payeurs et les leurs. Une lecture remise « par bon » ou
 *    « par payeur » rougit ici, avec le chiffre.
 * 2. **Le coût ne remonte pas.** Les plafonds sont la mesure du jour ; un lot
 *    du plan qui supprime une lecture abaisse le sien. S'il monte, ce n'est
 *    pas la constante qu'il faut changer : c'est une lecture qui vient
 *    d'apparaître, et il faut savoir laquelle.
 *
 * ⚠️ Le compteur compte le processus entier : `drain` avant et après chaque
 * mesure, pour qu'aucun travail de fond n'entre dans le compte.
 */
import type { PointageMonthView } from "@lfd/backoffice-contracts";

import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import {
  closesAt,
  ctx,
  DAY_MS,
  invoicedPayer,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { handOver } from "./factories.js";
import { placeServedOrder } from "./served-order.js";

useCollectionReturnScene();

const ADJUSTMENTS = "/admin/accounting/adjustments";

/**
 * Les plafonds, en appels ORM (pas en instructions SQL), relevés le
 * 2027-01-01. La vue par clôture coûte moins que le jour parce que sa fenêtre
 * ne porte ici qu'une clôture, sans les offertes ni l'horizon de 36 jours.
 *
 * Les noms des payeurs viennent de la société en mémoire, lue en UNE fois
 * pour la liste (`CompanySnapshots.ofMany`), même à froid. Le mois en coûte
 * une de plus que le jour : une société y est aussi lue seule, au même
 * instant, par un autre lecteur, et la liste charge le reste à part — un
 * appel fixe, qui ne suit pas le nombre de payeurs (2 ou 6, même compte).
 *
 * Nos restaurants, jamais facturés, se lisent en UNE fois pour tous les payeurs
 * (`InHousePayersReader`).
 *
 * L'assiette se lit en deux temps (`readInvoicingBase`) : les identifiants de la
 * fenêtre, puis le détail des seuls bons à facturer. Un appel fixe de plus, pour
 * ne pas charger les lignes de tous les bons déjà facturés. La vue par clôture
 * n'a ici aucun bon à détailler : elle ne le paie pas.
 *
 * ⚠️ La scène n'a aucun brouillon : l'engagement des commandes à brouillon
 * (`LiveDrafts.among`) n'y coûte rien.
 */
const CEILINGS = {
  day: 38,
  month: 39,
  closures: 27,
  payer: 37,
} as const;

type Route = keyof typeof CEILINGS;

/** Un bon de ce payeur, servi `daysBefore` jours avant la clôture, remis et soldé. */
async function served(companyId: string, daysBefore: number): Promise<void> {
  const owner = await ctx.prisma.membership.findFirstOrThrow({
    where: { companyId },
    select: { userId: true },
  });
  const servedAt = new Date(closesAt.getTime() - daysBefore * DAY_MS);
  const order = await placeServedOrder(ctx, { buyerUserId: owner.userId, companyId, servedAt });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
}

/** Les appels ORM d'une seule requête HTTP, travail de fond exclu. */
async function operationsOf(run: () => Promise<unknown>): Promise<number> {
  const counter = ctx.app.get(SchemaOpsCounter);
  await ctx.drain();
  const before = counter.total();
  await run();
  await ctx.drain();
  return counter.total() - before;
}

/** Une entité et `payers` payeurs au mensuel, chacun avec deux bons servis le même jour. */
async function scene(payers: number): Promise<{ entityId: string; payerId: string }> {
  const entityId = await setUpEntity(staff);
  const ids: string[] = [];
  for (let index = 0; index < payers; index += 1) {
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt, {
      ownerSub: `budget-${index}`,
    });
    await served(payerId, 4);
    ids.push(payerId);
  }
  return { entityId, payerId: ids[0] ?? "" };
}

/** Ce que chaque lecture du tableau coûte, sur la scène posée. */
async function costs(entityId: string, payerId: string): Promise<Record<Route, number>> {
  const monthKey = new Date(closesAt.getTime() - DAY_MS).toISOString().slice(0, 7);
  const firstDay = new Date(closesAt.getTime() - 40 * DAY_MS).toISOString().slice(0, 10);
  const afterClosure = new Date(closesAt.getTime() + DAY_MS).toISOString().slice(0, 10);
  let view: PointageMonthView | null = null;
  const month = await operationsOf(async () => {
    view = jsonBody<PointageMonthView>(
      await staff().get(`${ADJUSTMENTS}/days?entityId=${entityId}&month=${monthKey}`).expect(200),
    );
  });
  const received = (view as PointageMonthView | null)?.days[0]?.day ?? "";
  expect(received).not.toBe("");
  return {
    month,
    day: await operationsOf(() =>
      staff().get(`${ADJUSTMENTS}/day?entityId=${entityId}&day=${received}`).expect(200),
    ),
    closures: await operationsOf(() =>
      staff()
        .get(`${ADJUSTMENTS}/closures?entityId=${entityId}&from=${firstDay}&to=${afterClosure}`)
        .expect(200),
    ),
    payer: await operationsOf(() =>
      staff()
        .get(
          `${ADJUSTMENTS}/closures/${closesAt.toISOString()}/companies/${payerId}?entityId=${entityId}`,
        )
        .expect(200),
    ),
  };
}

describe("le budget d'opérations des lectures du pointage", () => {
  it("ne dépasse pas les plafonds mesurés, avec deux payeurs", async () => {
    const { entityId, payerId } = await scene(2);
    expect(await costs(entityId, payerId)).toEqual(CEILINGS);
  });

  it("coûte autant avec six payeurs qu'avec deux", async () => {
    const { entityId, payerId } = await scene(6);
    expect(await costs(entityId, payerId)).toEqual(CEILINGS);
  });
});
