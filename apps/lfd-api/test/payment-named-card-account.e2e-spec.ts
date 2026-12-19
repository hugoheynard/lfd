/**
 * E2E du **compte nommé pour la société qui vend** (`documentation/folie-event/plan-e4.md`,
 * § 6, lot E4.1) : `prepare` encaisse sur le compte qu'un sujet nomme s'il
 * est rattaché à la société, et la clé publique d'un sujet sans défaut de type
 * se relit sur sa ligne.
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : le
 * rattachement relu est celui que la vraie table tient, et la ligne d'un sujet
 * qui n'a pas de compte par défaut s'écrit et se relit en base.
 */
import { QueryBus } from "@nestjs/cqrs";

import { CardAccountNotLinkedToEntityError } from "../src/payment/card/domain/errors/card-account-entity-errors.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import {
  CardPayments,
  GetCardPublishableKeyQuery,
} from "../src/payment/channels/requests/index.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import {
  cardProvidersDouble,
  E2E_CARD_ACCOUNT,
  E2E_LABEL,
  e2eCardProviders,
} from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ENTITIES = "/admin/accounting/legal-entities";
/** Un type de sujet sans compte par défaut à la racine de composition. */
const NAMED_SUBJECT_TYPE = "folie_event_order";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: CardProviders, value: cardProvidersDouble("pi_named") },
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

async function linked(): Promise<{ readonly arcs: string; readonly val: string }> {
  const arcs = await company("Les Arcs Événements", "552100554");
  const val = await company("Val Événements", "732829320");
  await admin()
    .put(`/payment/admin/card-accounts/${E2E_CARD_ACCOUNT}/entities/${arcs}`)
    .expect(204);
  return { arcs, val };
}

describe("Un compte nommé pour la société qui vend (plan E4, § 6)", () => {
  it("prépare et rattache sur le compte nommé ; la clé publique se relit sur la ligne", async () => {
    const { arcs } = await linked();
    const payments = ctx.app.get(CardPayments);

    const { prepared } = await payments.prepare(NAMED_SUBJECT_TYPE, 1_500, arcs, E2E_LABEL, {
      account: E2E_CARD_ACCOUNT,
      legalEntityId: arcs,
    });
    await ctx.app
      .get(UnitOfWork)
      .run(() =>
        payments.attach({ type: NAMED_SUBJECT_TYPE, id: "fe_order_1" }, prepared, "first"),
      );

    expect(prepared.account).toBe(E2E_CARD_ACCOUNT);
    const row = await ctx.prisma.cardPayment.findFirstOrThrow({
      where: { subjectType: NAMED_SUBJECT_TYPE, subjectId: "fe_order_1" },
    });
    expect(row.account).toBe(E2E_CARD_ACCOUNT);
    await expect(
      ctx.app
        .get(QueryBus)
        .execute<GetCardPublishableKeyQuery, string>(
          new GetCardPublishableKeyQuery(NAMED_SUBJECT_TYPE, "fe_order_1"),
        ),
    ).resolves.toEqual(expect.any(String));
  });

  it("refuse le compte d'une autre société, sans rien créer chez le prestataire", async () => {
    const { val } = await linked();
    // Le prestataire doublé vit le temps de la suite : on compte ce que CE refus y ajoute.
    const issuedBefore = [...e2eCardProviders(ctx).provider.issued];

    await expect(
      ctx.app.get(CardPayments).prepare(NAMED_SUBJECT_TYPE, 1_500, val, E2E_LABEL, {
        account: E2E_CARD_ACCOUNT,
        legalEntityId: val,
      }),
    ).rejects.toBeInstanceOf(CardAccountNotLinkedToEntityError);
    expect(e2eCardProviders(ctx).provider.issued).toEqual(issuedBefore);
  });
});
