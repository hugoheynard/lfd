/**
 * **Folie Event — le journal des ventes** (`plan-e5.md`, § 12.7, lot E5.10),
 * sur le vrai Postgres : une facture et un avoir réels émis par `invoicing`,
 * `FEPART` pour une particulière, `FEPRO` pour une société sans compte, son
 * compte à elle une fois ouvert — sauf pour l'avoir d'une commande déjà
 * partie, qui suit sa facture ; un second fichier vide refusé ; le droit
 * `folie_event_fiscal` et le mur entre sociétés.
 */
import type {
  FolieEventBusinessLedgerAccountView,
  FolieEventLedgerEntityView,
  FolieEventLedgerSettingsView,
} from "@lfd/backoffice-contracts";
import { CSV_BOM } from "../src/platform/csv/csv-cells.js";
import { OutboxRelay } from "../src/platform/outbox/outbox-relay.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { nextEmail, nextIp } from "./folie-event-registration-scene.js";
import { MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import {
  ANA_BILLING,
  SELECTIONS,
  billed,
  hold,
  linkAccount,
  newSecret,
  pay,
  paying,
  sellingEvent,
  settled,
  ticked,
  type Opened,
  type Paying,
} from "./folie-event-purchases-scene.js";
import type { ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_ledger"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 947);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");
const LEDGER = "/folie-event/admin/ledger";
const CHIRAC_SIREN = "552100554";

const SETTINGS = {
  journalCode: "VEFE",
  personAccount: "FEPART",
  businessAccount: "FEPRO",
  salesAccounts: [
    { ratePercent: 20, account: "706100" },
    { ratePercent: 10, account: "706110" },
    { ratePercent: 5.5, account: "706155" },
  ],
  vatAccounts: [
    { ratePercent: 20, account: "445720" },
    { ratePercent: 10, account: "445710" },
    { ratePercent: 5.5, account: "445705" },
  ],
};

async function relayAll(): Promise<void> {
  const relay = ctx.app.get(OutboxRelay);
  for (let round = 0; round < 4; round += 1) {
    await relay.sweep();
    await ctx.drain();
  }
}

/** Une commande payée et facturée par une société, raison sociale et SIREN donnés. */
async function companyPurchase(event: ReadyEvent): Promise<Paying> {
  const selection = jsonBody<Opened>(
    await ctx
      .http()
      .post(SELECTIONS)
      .set("x-lfc-client-ip", nextIp())
      .send({
        eventSlug: event.slug,
        email: nextEmail("societe"),
        name: "Jacques",
        language: "fr",
        secret: newSecret(),
      })
      .expect(201),
  );
  await billed(ctx, selection, {
    ...ANA_BILLING,
    companyName: "CHIRAC SAS",
    siren: CHIRAC_SIREN,
    vatNumber: "FR40552100554",
  }).expect(204);
  await ticked(ctx, selection);
  await hold(ctx, event, selection, 2).expect(202);
  const { purchaseId, collection } = jsonBody<{
    purchaseId: string;
    collection: { token: string };
  }>(await pay(ctx, selection).expect(200));
  const buyer = {
    ...selection,
    purchaseId,
    providerRef: collection.token.replace(/_secret$/u, ""),
  };
  await settled(ctx, buyer);
  await relayAll();
  return buyer;
}

async function personPurchase(event: ReadyEvent): Promise<Paying> {
  const buyer = await paying(ctx, event, 1);
  await settled(ctx, buyer);
  await relayAll();
  return buyer;
}

async function refundOne(buyer: Paying): Promise<void> {
  const [ticket] = await ctx.prisma.folieEventTicket.findMany({
    where: { purchaseId: buyer.purchaseId },
    orderBy: { id: "asc" },
  });
  await admin()
    .post(`/folie-event/admin/purchases/${buyer.purchaseId}/refunds`)
    .set(INTENT_KEY, freshIntent())
    .send({ ticketIds: [ticket?.id ?? ""] })
    .expect(204);
}

function generate() {
  return admin()
    .post(`${LEDGER}/exports`)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId: arcs });
}

async function journals(): Promise<readonly FolieEventLedgerEntityView[]> {
  return jsonBody<readonly FolieEventLedgerEntityView[]>(
    await admin().get(`${LEDGER}/exports`).expect(200),
  );
}

/** Les lignes d'un fichier gardé, sans BOM ni en-tête. */
async function fileRows(exportId: string): Promise<readonly (readonly string[])[]> {
  const response = await admin()
    .get(`${LEDGER}/exports/${exportId}/file`)
    .expect(200)
    .expect("Content-Type", /text\/csv/u);
  return response.text
    .slice(CSV_BOM.length)
    .split("\r\n")
    .filter((line) => line !== "")
    .slice(1)
    .map((line) => line.split(";"));
}

const ACCOUNT = 3;
const DEBIT = 5;
const CREDIT = 6;
const CHANNEL = 7;

describe("Folie Events — le journal des ventes (plan-e5 § 12.7)", () => {
  it("FEPART, FEPRO, puis le compte de la société — l'avoir suit sa facture", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 20 });
    const ana = await personPurchase(event);
    const chirac = await companyPurchase(event);

    await admin()
      .get(`${LEDGER}/settings/${arcs}`)
      .expect(200)
      .expect({ legalEntityId: arcs, settings: null });
    expect(JSON.stringify((await generate().expect(409)).body)).toContain("n'est pas réglé");
    await admin().put(`${LEDGER}/settings/${arcs}`).send(SETTINGS).expect(204);

    const first = jsonBody<{ id: string }>(await generate().expect(201));
    const rows = await fileRows(first.id);
    const customers = rows.filter((row) => row[DEBIT] !== "");
    expect(customers.map((row) => row[ACCOUNT])).toEqual(['"FEPART"', '"FEPRO"']);
    expect(rows.every((row) => row[0] === '"VEFE"')).toBe(true);
    expect(rows.every((row) => row[CHANNEL] === '"stripe_lfc"')).toBe(true);
    await generate().expect(409);

    // La société reçoit son compte : l'avoir de sa commande déjà partie reste en FEPRO.
    const listed = jsonBody<readonly FolieEventBusinessLedgerAccountView[]>(
      await admin().get(`${LEDGER}/business-accounts`).query({ legalEntityId: arcs }).expect(200),
    );
    expect(listed).toEqual([
      { siren: CHIRAC_SIREN, name: "CHIRAC SAS", pieceCount: 1, code: null },
    ]);
    await admin()
      .put(`${LEDGER}/business-accounts/${arcs}/${CHIRAC_SIREN}`)
      .send({ code: "FECHIRAC" })
      .expect(204);
    await admin()
      .put(`${LEDGER}/business-accounts/${arcs}/${CHIRAC_SIREN}`)
      .send({ code: "FEAUTRE" })
      .expect(409);
    await refundOne(chirac);
    const second = jsonBody<{ id: string }>(await generate().expect(201));
    const refundRows = await fileRows(second.id);
    expect(refundRows[0]?.[ACCOUNT]).toBe('"FEPRO"');
    expect(refundRows.every((row) => row[CHANNEL] === '"stripe_lfc"')).toBe(true);
    expect(refundRows[0]?.[CREDIT]).not.toBe("");
    expect(refundRows.slice(1).every((row) => row[DEBIT] !== "")).toBe(true);

    // Une nouvelle commande de la société part à son compte.
    await companyPurchase(event);
    const third = jsonBody<{ id: string }>(await generate().expect(201));
    expect((await fileRows(third.id))[0]?.[ACCOUNT]).toBe('"FECHIRAC"');

    const entity = (await journals()).find(({ legalEntityId }) => legalEntityId === arcs);
    expect(entity?.exports.map(({ reference }) => reference.slice(-4))).toEqual([
      "0003",
      "0002",
      "0001",
    ]);
    expect(entity?.exports[1]?.netTtcCents).toBeLessThan(0);
    expect(ana.purchaseId).not.toBe(chirac.purchaseId);

    // Le journal se fige au premier fichier.
    await admin()
      .put(`${LEDGER}/settings/${arcs}`)
      .send({ ...SETTINGS, journalCode: "VEFE2" })
      .expect(409);
    const settings = jsonBody<FolieEventLedgerSettingsView>(
      await admin().get(`${LEDGER}/settings/${arcs}`).expect(200),
    );
    expect(settings.settings?.journalLocked).toBe(true);
  });

  it("montre une société avant sa première facture : ses comptes se règlent d'avance", async () => {
    expect(await journals()).toContainEqual(
      expect.objectContaining({ legalEntityId: arcs, ready: [], blocked: [], exports: [] }),
    );
  });

  it("refuse le journal du commerce, et tient le droit, le mur et des filtres stricts", async () => {
    await admin()
      .put(`${LEDGER}/settings/${arcs}`)
      .send({ ...SETTINGS, journalCode: "VE3" })
      .expect(400);
    await ctx.asSub(MARIE_SUB).get(`${LEDGER}/exports`).expect(403);
    await ctx.asSub(MARIE_SUB).put(`${LEDGER}/settings/${arcs}`).send(SETTINGS).expect(403);
    await admin().get(`${LEDGER}/settings/inconnue`).expect(404);
    await admin()
      .get(`${LEDGER}/business-accounts`)
      .query({ legalEntityId: "inconnue" })
      .expect(404);
    await admin()
      .get(`${LEDGER}/business-accounts`)
      .query({ legalEntityId: arcs, other: "x" })
      .expect(400);
    await admin().get(`${LEDGER}/exports/inconnu/file`).expect(404);
  });
});
