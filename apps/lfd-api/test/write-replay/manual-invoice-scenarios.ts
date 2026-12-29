import { jsonBody } from "../e2e-harness.js";
import { addBillingAddress, createCompany } from "../factories.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ReplayWorld, type ScenarioSet } from "./scenario.js";
import { completeEntity, today } from "./seeds.js";

const CONTROLLER =
  "lafoliecoffee/accounting/manual-invoicing/http/admin-manual-invoices.controller.ts";
const ROUTE = "/admin/accounting/manual-invoices";
const ACTIVITIES_CONTROLLER =
  "lafoliecoffee/accounting/manual-invoicing/http/admin-accounting-activities.controller.ts";
const ACTIVITIES = "/admin/accounting/activities";
const ARTICLES_CONTROLLER =
  "lafoliecoffee/accounting/manual-invoicing/http/admin-manual-invoice-articles.controller.ts";
const ARTICLES = "/admin/accounting/manual-invoice-articles";

/**
 * Un nom d'activité neuf à chaque passage : la table est préservée par le
 * harnais (ses comptes sont figés), un nom fixe serait pris au second.
 */
const activityName = (): string => `Rejeu ${freshIntent()}`;

const ARTICLE = {
  label: "Coffret",
  unitCode: "H87",
  defaultUnitPriceMillicents: 2_000_000,
  vatRatePercent: 5.5,
  activityId: "btob-sales-pf",
};

/** Un article créé par sa route, à reprendre. */
async function seededArticle(world: ReplayWorld, archived: boolean): Promise<string> {
  const response = await world.ctx
    .asSub(STAFF)
    .post(ARTICLES)
    .set(INTENT_KEY, freshIntent())
    .send({ code: "COFFRET", ...ARTICLE })
    .expect(201);
  const { id } = jsonBody<{ id: string }>(response);
  if (archived) {
    await world.ctx
      .asSub(STAFF)
      .post(`${ARTICLES}/${id}/archive`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);
  }
  return id;
}

/** Une entité complète et un client au virement, prêts à recevoir une facture libre. */
async function issuableWorld(world: ReplayWorld): Promise<{ entityId: string; companyId: string }> {
  const entityId = await completeEntity(world.ctx);
  const company = await createCompany(world.ctx.prisma, { raisonSociale: "Boulangerie du Port" });
  await addBillingAddress(world.ctx.prisma, company.id);
  await world.ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045" },
  });
  return { entityId, companyId: company.id };
}

function invoiceBody(world: ReplayWorld, entityId: string, companyId: string): object {
  return {
    legalEntityId: entityId,
    activityId: "btob-sales-pf",
    buyer: { kind: "company", companyId },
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

/**
 * La facture libre (`plan-facture-libre.md`, L4) : rejouée avec la même
 * intention, l'émission rend la même facture — une seule pièce, un seul
 * numéro, un seul fait.
 */
export const MANUAL_INVOICE_SCENARIOS: ScenarioSet = {
  [routeKey(CONTROLLER, "issue")]: async (world) => {
    const { entityId, companyId } = await issuableWorld(world);
    return { sub: STAFF, path: ROUTE, body: invoiceBody(world, entityId, companyId) };
  },

  /** Rejoué avec la même intention, l'avoir rend le même avoir : un seul 381, un seul numéro. */
  [routeKey(CONTROLLER, "credit")]: async (world) => {
    const { entityId, companyId } = await issuableWorld(world);
    const response = await world.ctx
      .asSub(STAFF)
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send(invoiceBody(world, entityId, companyId))
      .expect(201);
    const { id } = jsonBody<{ id: string }>(response);
    return {
      sub: STAFF,
      path: `${ROUTE}/${id}/credit-notes`,
      body: { amountCents: 500, reason: "Geste commercial" },
    };
  },

  /** Rejoué, le rangement ne change l'activité et n'écrit au journal qu'une fois. */
  [routeKey(CONTROLLER, "classify")]: async (world) => {
    const { entityId, companyId } = await issuableWorld(world);
    const response = await world.ctx
      .asSub(STAFF)
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send(invoiceBody(world, entityId, companyId))
      .expect(201);
    const { id } = jsonBody<{ id: string }>(response);
    return { sub: STAFF, path: `${ROUTE}/${id}/activity`, body: { activityId: "outside-ledger" } };
  },

  /**
   * Rejoué avec la même intention, « Envoyer la facture » ne demande l'envoi
   * qu'une fois : un seul fait `invoice.notice_send_requested`. La facture
   * part retenue (envoi manuel, le défaut d'une entité) à un ponctuel qui a
   * une adresse.
   */
  [routeKey(CONTROLLER, "sendNotice")]: async (world) => {
    const entityId = await completeEntity(world.ctx);
    const response = await world.ctx
      .asSub(STAFF)
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send({
        ...invoiceBody(world, entityId, ""),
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
      })
      .expect(201);
    const { id } = jsonBody<{ id: string }>(response);
    return { sub: STAFF, path: `${ROUTE}/${id}/notice` };
  },

  /** Rejouée, l'ouverture rend la même activité : une seule ligne, un seul fait. */
  [routeKey(ACTIVITIES_CONTROLLER, "create")]: () =>
    Promise.resolve({ sub: STAFF, path: ACTIVITIES, body: { name: activityName() } }),

  /** Rejouée, la version de compte n'est ajoutée qu'une fois. */
  [routeKey(ACTIVITIES_CONTROLLER, "addAccount")]: async (world) => {
    const response = await world.ctx
      .asSub(STAFF)
      .post(ACTIVITIES)
      .set(INTENT_KEY, freshIntent())
      .send({ name: activityName() })
      .expect(201);
    const { id } = jsonBody<{ id: string }>(response);
    return {
      sub: STAFF,
      path: `${ACTIVITIES}/${id}/accounts`,
      body: { ratePercent: 20, account: "706100", effectiveFrom: today(world) },
    };
  },

  [routeKey(ARTICLES_CONTROLLER, "create")]: () =>
    Promise.resolve({ sub: STAFF, path: ARTICLES, body: { code: "COFFRET", ...ARTICLE } }),

  [routeKey(ARTICLES_CONTROLLER, "revise")]: async (world) => ({
    sub: STAFF,
    path: `${ARTICLES}/${await seededArticle(world, false)}`,
    body: { ...ARTICLE, label: "Coffret garni" },
  }),

  [routeKey(ARTICLES_CONTROLLER, "archive")]: async (world) => ({
    sub: STAFF,
    path: `${ARTICLES}/${await seededArticle(world, false)}/archive`,
  }),

  [routeKey(ARTICLES_CONTROLLER, "restore")]: async (world) => ({
    sub: STAFF,
    path: `${ARTICLES}/${await seededArticle(world, true)}/restore`,
  }),
};
