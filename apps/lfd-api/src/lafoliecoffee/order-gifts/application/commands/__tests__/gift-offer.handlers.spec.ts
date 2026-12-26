import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  BEFORE,
  CIDER,
  GALETTE,
  giftOffer,
  NOW,
  OPERATION,
  terms,
} from "../../../domain/entities/__tests__/gift-offer.fixture.js";
import {
  GiftArticleByWeightError,
  GiftArticleUnknownError,
  GiftOfferNotFoundError,
  GiftOperationWithoutEligibleArticleError,
  UnknownGiftOperationError,
} from "../../../domain/errors/gift-offer-errors.js";
import {
  article,
  FixedEngagements,
  FixedGiftArticles,
  FixedGiftOperations,
  InMemoryGiftOffers,
} from "../../services/__tests__/gift-doubles.js";
import { GiftOfferTermsCheck } from "../../services/gift-offer-terms-check.js";
import { ArchiveGiftOfferCommand } from "../archive-gift-offer.command.js";
import { ArchiveGiftOfferHandler } from "../archive-gift-offer.handler.js";
import { CreateGiftOfferCommand } from "../create-gift-offer.command.js";
import { CreateGiftOfferHandler } from "../create-gift-offer.handler.js";
import { EditGiftOfferCommand } from "../edit-gift-offer.command.js";
import { EditGiftOfferHandler } from "../edit-gift-offer.handler.js";
import { PauseGiftOfferCommand } from "../pause-gift-offer.command.js";
import { PauseGiftOfferHandler } from "../pause-gift-offer.handler.js";
import { ResumeGiftOfferCommand } from "../resume-gift-offer.command.js";
import { ResumeGiftOfferHandler } from "../resume-gift-offer.handler.js";

const LABEL = { subjectLabel: "Cidre" };

function scene(
  articles = new FixedGiftArticles(),
  operations = new FixedGiftOperations(),
  counts: Readonly<Record<string, readonly [number, number]>> = {},
) {
  const trace: string[] = [];
  const offers = new InMemoryGiftOffers([giftOffer()], trace);
  const events = new RecordingPublisher();
  const clock = new FixedClock(NOW);
  const uow = new DirectUnitOfWork();
  const check = new GiftOfferTermsCheck(articles, operations);
  const create = new CreateGiftOfferHandler(
    offers,
    check,
    new FixedIdGenerator("offer"),
    clock,
    events,
    uow,
    inMemoryIntents(),
  );
  const engagements = new FixedEngagements(counts, trace);
  const edit = new EditGiftOfferHandler(offers, engagements, check, events, uow);
  const facts = () => events.traced.map((event) => event.journalFact());
  return { offers, events, clock, uow, check, create, edit, facts, trace };
}

describe("CreateGiftOfferHandler", () => {
  it("crée, signe et journalise ; le même envoi rejoué rend la même offre", async () => {
    const { offers, create, facts } = scene();
    const command = new CreateGiftOfferCommand(terms(), "staff_7", "key");

    const id = await create.execute(command);

    expect(await create.execute(command)).toBe(id);
    expect(offers.rows.size).toBe(2);
    expect(offers.stored(id).snapshot()).toMatchObject({ createdBy: "staff_7", createdAt: NOW });
    expect(facts()).toEqual([
      {
        type: "order_gift_offer.created",
        subjectType: "order_gift_offer",
        subjectId: id,
        payload: {
          ...LABEL,
          itemSku: CIDER,
          rule: "per_item",
          orderLimit: 2,
          maxGifts: null,
          audience: "public",
          operationKey: OPERATION,
          startsAt: BEFORE.toISOString(),
          endsAt: null,
        },
      },
    ]);
  });

  it.each<[string, FixedGiftArticles, FixedGiftOperations, new (...args: never[]) => Error]>([
    [
      "un article inconnu",
      new FixedGiftArticles([]),
      new FixedGiftOperations(),
      GiftArticleUnknownError,
    ],
    [
      "un article au poids",
      new FixedGiftArticles([article(CIDER, { saleUnit: "weight" })]),
      new FixedGiftOperations(),
      GiftArticleByWeightError,
    ],
    [
      "une opération retirée",
      new FixedGiftArticles(),
      new FixedGiftOperations([GALETTE], true),
      UnknownGiftOperationError,
    ],
    [
      "une opération qui ne vend que des déclinaisons du produit offert",
      new FixedGiftArticles([
        article(CIDER, { productId: "p_cidre" }),
        article("CID-MAGNUM", { productId: "p_cidre" }),
      ]),
      new FixedGiftOperations([CIDER, "CID-MAGNUM"]),
      GiftOperationWithoutEligibleArticleError,
    ],
    [
      "une opération sans article",
      new FixedGiftArticles(),
      new FixedGiftOperations([]),
      GiftOperationWithoutEligibleArticleError,
    ],
  ])("refuse %s, sans rien écrire", async (_label, articles, operations, error) => {
    const { offers, create, facts } = scene(articles, operations);

    await expect(
      create.execute(new CreateGiftOfferCommand(terms(), "staff_7", "key")),
    ).rejects.toThrow(error);
    expect(offers.rows.size).toBe(1);
    expect(facts()).toEqual([]);
  });
});

it("offre un article vendu en ligne, et même dans l'opération, si un autre y donne droit", async () => {
  const { offers, create } = scene(
    new FixedGiftArticles(
      [article(CIDER, { productId: "p_cidre" }), article(GALETTE, { productId: "p_galette" })],
      [GALETTE, CIDER],
    ),
    new FixedGiftOperations([GALETTE, CIDER]),
  );

  await create.execute(new CreateGiftOfferCommand(terms(), "staff_7", "key"));

  expect(offers.rows.size).toBe(2);
});

describe("EditGiftOfferHandler", () => {
  it("compte sous le verrou, écrit, et ne journalise que le diff", async () => {
    const { offers, edit, facts, trace } = scene(undefined, undefined, { offer_1: [2, 6] });

    await edit.execute(new EditGiftOfferCommand("offer_1", terms({ orderLimit: 5, maxGifts: 9 })));

    expect(trace).toEqual(["lock offer_1", "count offer_1"]);
    expect(offers.stored("offer_1").snapshot()).toMatchObject({ orderLimit: 5, maxGifts: 9 });
    expect(facts().map(({ type, payload }) => ({ type, payload }))).toEqual([
      {
        type: "order_gift_offer.edited",
        payload: {
          ...LABEL,
          changes: { orderLimit: { from: 2, to: 5 }, maxGifts: { from: null, to: 9 } },
        },
      },
    ]);
  });

  it("sans changement, n'écrit ni ne journalise ; inconnue, elle refuse", async () => {
    const { offers, edit, facts } = scene();

    await edit.execute(new EditGiftOfferCommand("offer_1", terms()));

    expect(offers.saves).toBe(0);
    expect(facts()).toEqual([]);
    await expect(edit.execute(new EditGiftOfferCommand("fantome", terms()))).rejects.toThrow(
      GiftOfferNotFoundError,
    );
  });
});

describe("suspendre, reprendre et archiver", () => {
  it("un fait chacun", async () => {
    const { offers, check, events, clock, uow, facts } = scene();

    await new PauseGiftOfferHandler(offers, check, clock, events, uow).execute(
      new PauseGiftOfferCommand("offer_1"),
    );
    expect(offers.stored("offer_1").snapshot().pausedAt).toEqual(NOW);
    await new ResumeGiftOfferHandler(offers, check, events, uow).execute(
      new ResumeGiftOfferCommand("offer_1"),
    );
    expect(offers.stored("offer_1").snapshot().pausedAt).toBeNull();
    await new ArchiveGiftOfferHandler(offers, check, clock, events, uow).execute(
      new ArchiveGiftOfferCommand("offer_1"),
    );
    expect(offers.stored("offer_1").snapshot().archivedAt).toEqual(NOW);

    expect(facts().map(({ type, payload }) => [type, payload])).toEqual([
      ["order_gift_offer.paused", LABEL],
      ["order_gift_offer.resumed", LABEL],
      ["order_gift_offer.archived", LABEL],
    ]);
  });

  it("ne reprend pas une offre dont l'opération n'a plus d'article qui y donne droit", async () => {
    const { offers, check, events, uow } = scene(undefined, new FixedGiftOperations([]));
    offers.stored("offer_1").pause(NOW);

    await expect(
      new ResumeGiftOfferHandler(offers, check, events, uow).execute(
        new ResumeGiftOfferCommand("offer_1"),
      ),
    ).rejects.toThrow(GiftOperationWithoutEligibleArticleError);
  });
});
