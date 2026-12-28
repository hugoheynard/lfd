/**
 * E2E des **sociétés d'un compte d'encaissement par carte**, sous
 * `/payment/admin/card-accounts` (`documentation/folie-event/plan-e4.md`,
 * § 6, lot E4.0), et des deux lectures que `payment` en publie.
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * paire tient en base (rejouer n'écrit qu'une ligne et qu'un fait), la
 * société se relit à `legal-entities`, le droit `payment_accounts` ferme la
 * route, et la table refuse qu'on efface un rattachement.
 */
import type { CardAccountView, StaffResource } from "@lfd/backoffice-contracts";

import {
  CardAccountsOfEntity,
  PaymentMethodsOfEntity,
} from "../src/payment/channels/requests/index.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { cardProvidersDouble, E2E_CARD_ACCOUNT } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ACCOUNTS = "/payment/admin/card-accounts";
const ENTITIES = "/admin/accounting/legal-entities";
const MARIE_SUB = "staff-marie";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: CardProviders, value: cardProvidersDouble("pi_entities") },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub("staff-e2e");
const marie = () => ctx.asSub(MARIE_SUB);
const link = (account: string, entity: string) => `${ACCOUNTS}/${account}/entities/${entity}`;

async function company(name: string, siren: string): Promise<string> {
  const response = await admin()
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name,
      legalForm: "SAS",
      siren,
      rcs: `Chambéry B ${siren}`,
      shareCapitalCents: 1_000_000,
      vatNumber: "",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

/** Marie, dans l'équipe, avec le seul droit donné. */
async function hireMarie(resource: StaffResource): Promise<void> {
  const person = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Marie",
      lastName: "Blanc",
      email: "marie@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: MARIE_SUB,
    },
  });
  await ctx.prisma.staffPermissionOverride.create({
    data: { staffUserId: person.id, resource, action: "write", effect: "allow" },
  });
}

function linkedFacts() {
  return ctx.prisma.activityEvent.findMany({ where: { type: "card_account.entity_linked" } });
}

describe("payment — rattacher un compte de carte à une société", () => {
  it("rattache, et rejouer n'écrit ni une ligne ni un fait de plus", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");

    await admin().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);
    await admin().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);

    const rows = await ctx.prisma.cardAccountEntity.findMany();
    expect(rows).toEqual([
      expect.objectContaining({
        account: E2E_CARD_ACCOUNT,
        legalEntityId: arcs,
        linkedBy: E2E_STAFF_ID,
      }),
    ]);
    const facts = await linkedFacts();
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      subjectType: "card_account",
      subjectId: E2E_CARD_ACCOUNT,
      payload: { legalEntity: { id: arcs, name: "La Folie Douce Les Arcs" } },
    });
  });

  it("la liste dit chaque compte du registre, s'il est prêt, et ses sociétés", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    const list = async () =>
      jsonBody<readonly CardAccountView[]>(await admin().get(ACCOUNTS).expect(200));
    expect(await list()).toEqual([{ account: E2E_CARD_ACCOUNT, ready: true, entities: [] }]);

    await admin().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);

    const [account] = await list();
    expect(account?.entities.map(({ legalEntityId }) => legalEntityId)).toEqual([arcs]);
    await hireMarie("folie_event_programme");
    await marie().get(ACCOUNTS).expect(403);
  });

  it("un compte sert plusieurs sociétés", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    const val = await company("La Folie Douce Val d'Isère", "732829320");

    await admin().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);
    await admin().put(link(E2E_CARD_ACCOUNT, val)).expect(204);

    expect(await ctx.prisma.cardAccountEntity.count()).toBe(2);
  });

  it("refuse une société inconnue (404) et un compte hors du registre (404)", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");

    const unknownEntity = await admin().put(link(E2E_CARD_ACCOUNT, "le-nulle-part")).expect(404);
    expect(JSON.stringify(unknownEntity.body)).toContain("choisissez-la dans la liste");
    await admin().put(link("lfc-inconnu", arcs)).expect(404);

    expect(await ctx.prisma.cardAccountEntity.count()).toBe(0);
    expect(await linkedFacts()).toEqual([]);
  });

  it("sans le droit `payment_accounts`, la route est fermée (403)", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    await hireMarie("card_payments");

    await marie().put(link(E2E_CARD_ACCOUNT, arcs)).expect(403);
    expect(await ctx.prisma.cardAccountEntity.count()).toBe(0);
  });

  it("avec le droit seul, la route s'ouvre", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    await hireMarie("payment_accounts");

    await marie().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);
  });

  it("la base refuse d'effacer ou de modifier un rattachement", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    await admin().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);

    await expect(ctx.prisma.cardAccountEntity.deleteMany()).rejects.toThrow(
      /ne se modifie ni ne s'efface/u,
    );
    await expect(
      ctx.prisma.cardAccountEntity.updateMany({ data: { linkedBy: "quelqu-un" } }),
    ).rejects.toThrow(/ne se modifie ni ne s'efface/u);
    expect(await ctx.prisma.cardAccountEntity.count()).toBe(1);
  });
});

describe("payment — ce que l'encaissement répond d'une société", () => {
  it("les comptes prêts et les moyens : la carte une fois rattachée, jamais le virement sans créancier", async () => {
    const arcs = await company("La Folie Douce Les Arcs", "552100554");
    const accounts = ctx.app.get(CardAccountsOfEntity);
    const methods = ctx.app.get(PaymentMethodsOfEntity);

    expect(await accounts.of(arcs)).toEqual([]);
    expect(await methods.of(arcs)).toEqual({
      card: { available: false, accounts: [] },
      transfer: { available: false },
    });

    await admin().put(link(E2E_CARD_ACCOUNT, arcs)).expect(204);

    expect(await accounts.of(arcs)).toEqual([E2E_CARD_ACCOUNT]);
    expect(await methods.of(arcs)).toEqual({
      card: { available: true, accounts: [E2E_CARD_ACCOUNT] },
      transfer: { available: false },
    });
  });

  it("une société inconnue n'a pas de moyens", async () => {
    expect(await ctx.app.get(PaymentMethodsOfEntity).of("le-nulle-part")).toBeNull();
    expect(await ctx.app.get(CardAccountsOfEntity).of("le-nulle-part")).toEqual([]);
  });
});
