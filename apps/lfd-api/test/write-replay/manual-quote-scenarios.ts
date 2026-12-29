import { jsonBody } from "../e2e-harness.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ReplayWorld, type ScenarioSet } from "./scenario.js";
import { completeEntity, today } from "./seeds.js";

const CONTROLLER =
  "lafoliecoffee/accounting/manual-invoicing/http/admin-manual-quotes.controller.ts";
const ROUTE = "/admin/accounting/manual-quotes";

function quoteBody(world: ReplayWorld, entityId: string): object {
  return {
    legalEntityId: entityId,
    activityId: "btob-sales-pf",
    buyer: {
      kind: "one_off",
      buyer: {
        kind: "business",
        name: "Traiteur Martin",
        legalForm: "SAS",
        siren: "732829320",
        vatNumber: "FR40732829320",
        addressLines: ["4 place du Marché", "73000 Chambéry"],
        countryCode: "FR",
        email: "compta@traiteur-martin.test",
        ledgerChoice: "own",
      },
    },
    deliveredOn: today(world),
    payment: { choice: "transfer" },
    entries: [
      {
        kind: "line",
        line: {
          label: "Coffret",
          quantityThousandths: 1_000,
          unitPriceMillicents: 1_000_000,
          vatRate: 20,
        },
      },
    ],
  };
}

/** Un brouillon créé par sa route ; envoyé si demandé. */
async function seededQuote(
  world: ReplayWorld,
  sent: boolean,
): Promise<{ id: string; entityId: string }> {
  const entityId = await completeEntity(world.ctx);
  const response = await world.ctx
    .asSub(STAFF)
    .post(ROUTE)
    .set(INTENT_KEY, freshIntent())
    .send(quoteBody(world, entityId))
    .expect(201);
  const { id } = jsonBody<{ id: string }>(response);
  if (sent) {
    await world.ctx
      .asSub(STAFF)
      .post(`${ROUTE}/${id}/send`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);
  }
  return { id, entityId };
}

/**
 * Le devis libre (`plan-facture-libre.md`, L9) : rejoué avec la même
 * intention, chaque geste rend la même réponse — un devis, un numéro, une
 * facture, un fait.
 */
export const MANUAL_QUOTE_SCENARIOS: ScenarioSet = {
  [routeKey(CONTROLLER, "create")]: async (world) => ({
    sub: STAFF,
    path: ROUTE,
    body: quoteBody(world, await completeEntity(world.ctx)),
  }),

  [routeKey(CONTROLLER, "revise")]: async (world) => {
    const { id, entityId } = await seededQuote(world, false);
    return {
      sub: STAFF,
      path: `${ROUTE}/${id}`,
      body: { ...quoteBody(world, entityId), deliveryCents: 500 },
    };
  },

  [routeKey(CONTROLLER, "send")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${(await seededQuote(world, false)).id}/send`,
  }),

  [routeKey(CONTROLLER, "sendNotice")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${(await seededQuote(world, true)).id}/notice`,
  }),

  [routeKey(CONTROLLER, "decline")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${(await seededQuote(world, true)).id}/decline`,
    body: { reason: "Trop cher" },
  }),

  /** Rejoué, le dépôt ne range pas un second exemplaire. */
  [routeKey(CONTROLLER, "attachSigned")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${(await seededQuote(world, true)).id}/signed`,
    files: [
      {
        field: "file",
        content: Buffer.from("%PDF-1.4\n%%EOF", "latin1"),
        filename: "signe.pdf",
        contentType: "application/pdf",
      },
    ],
  }),

  /** Rejouée, la facturation rend la même facture : une seule pièce, un seul numéro. */
  [routeKey(CONTROLLER, "invoice")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${(await seededQuote(world, true)).id}/invoice`,
  }),

  [routeKey(CONTROLLER, "duplicate")]: async (world) => ({
    sub: STAFF,
    path: `${ROUTE}/${(await seededQuote(world, true)).id}/duplicate`,
  }),
};
