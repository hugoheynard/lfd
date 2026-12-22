import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { BillingPayerNotFoundError } from "../../../domain/errors/billing-mode-errors.js";
import {
  ModeChangeBlocksCardInvoicingChangeError,
  NoScheduledCardInvoicingError,
  NotACardInvoicingPayerError,
  PublicPayerCardGroupingRefusedError,
} from "../../../domain/errors/card-invoicing-errors.js";
import { InvalidCardGroupingError } from "../../../domain/errors/invalid-card-grouping.error.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { GetPayerCardInvoicingHandler } from "../../queries/get-payer-card-invoicing.handler.js";
import { GetPayerCardInvoicingQuery } from "../../queries/get-payer-card-invoicing.query.js";
import { CancelPayerCardInvoicingCommand } from "../cancel-payer-card-invoicing.command.js";
import { CancelPayerCardInvoicingHandler } from "../cancel-payer-card-invoicing.handler.js";
import { SetPayerCardInvoicingCommand } from "../set-payer-card-invoicing.command.js";
import { SetPayerCardInvoicingHandler } from "../set-payer-card-invoicing.handler.js";
import {
  FixedStandings,
  ModeDatesStore,
  PAYER,
  PayerModesStore,
  StoreModeDatesReader,
  StorePayerModesReader,
} from "./billing-mode-doubles.js";
import {
  FixedCardOrdersAwaitingInvoice,
  InMemoryPayerCardInvoicing,
  PayerCardInvoicingStore,
  StorePayerCardInvoicingReader,
} from "./card-invoicing-doubles.js";
import { OnlyLe1, RecordingPayerLock } from "./collection-means-doubles.js";
import { declaredEntity, SettingSteps, StepEntities } from "./mandate-setting-doubles.js";

/** Le 8 octobre 2026, horloge FIXE : la prochaine clôture du mensuel est le 1er novembre. */
const NOW = paris("2026-10-08", "11:00");
const REASON = "Le client veut une facture par mois";

const SITE = {
  companyId: "cmp_site",
  name: "Site Annexe",
  active: true,
  public: false,
  follows: [
    {
      companyId: "cmp_site",
      payerId: PAYER.companyId,
      payerName: PAYER.name,
      validFrom: paris("2026-09-01"),
      validTo: null,
    },
  ],
};
const NEWCOMER = {
  companyId: "cmp_new",
  name: "Le Nouveau",
  active: true,
  public: false,
  follows: [],
};
const SCHOOL = {
  companyId: "cmp_school",
  name: "École du Mont-Blanc",
  active: true,
  public: true,
  follows: [],
};

function world() {
  const entities = new StepEntities(new SettingSteps());
  entities.rows.set("le1", declaredEntity());
  const store = new PayerCardInvoicingStore();
  const modes = new PayerModesStore();
  const lock = new RecordingPayerLock();
  const clock = new FixedClock(NOW);
  const events = new RecordingPublisher();
  const standings = new FixedStandings([PAYER, SITE, NEWCOMER, SCHOOL]);
  // L'ordre compte : la lecture des commandes doit suivre le verrou du payeur.
  const order: string[] = [];
  const cardOrders = new FixedCardOrdersAwaitingInvoice(new Set([PAYER.companyId]), () =>
    order.push(`read:${String(lock.locked.length)}`),
  );
  return {
    store,
    modes,
    lock,
    events,
    order,
    cardOrders,
    set: new SetPayerCardInvoicingHandler(
      entities,
      standings,
      new StoreModeDatesReader(new ModeDatesStore()),
      new StorePayerModesReader(modes),
      new InMemoryPayerCardInvoicing(store),
      cardOrders,
      lock,
      clock,
      new FixedIdGenerator("seg"),
      events,
      new DirectUnitOfWork(),
    ),
    cancel: new CancelPayerCardInvoicingHandler(
      entities,
      standings,
      new InMemoryPayerCardInvoicing(store),
      clock,
      events,
      new DirectUnitOfWork(),
      lock,
    ),
    read: new GetPayerCardInvoicingHandler(
      new OnlyLe1(),
      standings,
      new StorePayerCardInvoicingReader(store),
      clock,
    ),
  };
}

const toGrouped = (companyId: string, reason = REASON) =>
  new SetPayerCardInvoicingCommand("le1", companyId, "per_period", reason, "staff_1");

describe("SetPayerCardInvoicingHandler", () => {
  it("programme le regroupement d'un payeur dont une commande carte attend sa facture, et le journalise", async () => {
    const w = world();

    await w.set.execute(toGrouped(PAYER.companyId));

    expect(w.store.rows).toHaveLength(1);
    expect(w.store.rows[0]).toMatchObject({
      payerCompanyId: PAYER.companyId,
      grouping: "per_period",
      effectiveFrom: paris("2026-11-01"),
      reason: REASON,
      createdByStaffId: "staff_1",
    });
    const fact = w.events.traced[0]?.journalFact();
    expect(fact).toMatchObject({
      type: "payer.card_invoicing_changed",
      subjectId: PAYER.companyId,
    });
    expect(fact?.payload).toEqual({
      subjectLabel: "Le Bistrot",
      legalEntity: { id: "le1", name: "La Folie Douce" },
      from: "per_order",
      to: "per_period",
      effectiveAt: paris("2026-11-01").toISOString(),
      immediate: false,
      reason: REASON,
    });
  });

  it("lit les commandes carte SOUS le verrou du payeur", async () => {
    const w = world();

    await w.set.execute(toGrouped(PAYER.companyId));

    expect(w.lock.locked).toEqual([PAYER.companyId]);
    expect(w.order).toEqual(["read:1"]);
  });

  it("aucune commande carte n'attend : regroupé tout de suite, daté de la dernière clôture", async () => {
    const w = world();

    await w.set.execute(toGrouped(NEWCOMER.companyId));

    expect(w.store.rows[0]?.effectiveFrom).toEqual(paris("2026-10-01"));
    expect(w.events.traced[0]?.journalFact().payload).toMatchObject({ immediate: true });
    expect(
      await w.read.execute(new GetPayerCardInvoicingQuery("le1", NEWCOMER.companyId)),
    ).toMatchObject({
      grouping: "per_period",
      since: paris("2026-10-01").toISOString(),
      scheduled: null,
    });
  });

  it("le même réglage redemandé : ni écriture ni fait", async () => {
    const w = world();
    await w.set.execute(
      new SetPayerCardInvoicingCommand("le1", PAYER.companyId, "per_order", REASON, "s"),
    );
    await w.set.execute(toGrouped(PAYER.companyId));
    await w.set.execute(toGrouped(PAYER.companyId));

    expect(w.store.saves).toBe(1);
    expect(w.events.factTypes()).toHaveLength(1);
  });

  it("refuse le regroupement à un client public, sans verrou ni écriture", async () => {
    const w = world();

    await expect(w.set.execute(toGrouped(SCHOOL.companyId))).rejects.toThrow(
      PublicPayerCardGroupingRefusedError,
    );
    expect(w.store.rows).toEqual([]);
    expect(w.lock.locked).toEqual([]);
  });

  it("refuse pendant un changement de mode programmé", async () => {
    const w = world();
    w.modes.rows.push({
      id: "m1",
      legalEntityId: "le1",
      payerCompanyId: PAYER.companyId,
      effectiveFrom: paris("2026-11-01"),
      mode: "weekly",
      createdAt: paris("2026-10-02"),
      createdByStaffId: "s",
      cancelledAt: null,
      cancelledByStaffId: null,
    });

    await expect(w.set.execute(toGrouped(PAYER.companyId))).rejects.toThrow(
      ModeChangeBlocksCardInvoicingChangeError,
    );
    expect(w.store.rows).toEqual([]);
  });

  it("refuse un site qui suit son principal, un compte inconnu, un réglage inconnu, une société inconnue", async () => {
    const w = world();
    await expect(w.set.execute(toGrouped(SITE.companyId))).rejects.toThrow(
      NotACardInvoicingPayerError,
    );
    await expect(w.set.execute(toGrouped("ghost"))).rejects.toThrow(BillingPayerNotFoundError);
    await expect(
      w.set.execute(
        new SetPayerCardInvoicingCommand("le1", PAYER.companyId, "monthly", REASON, "s"),
      ),
    ).rejects.toThrow(InvalidCardGroupingError);
    await expect(
      w.set.execute(
        new SetPayerCardInvoicingCommand("inconnue", PAYER.companyId, "per_period", REASON, "s"),
      ),
    ).rejects.toThrow(LegalEntityNotFoundError);
    expect(w.store.rows).toHaveLength(0);
  });
});

describe("CancelPayerCardInvoicingHandler", () => {
  it("annule le programmé sous le verrou : garde la ligne, pose l'annulation, journalise", async () => {
    const w = world();
    await w.set.execute(toGrouped(PAYER.companyId));
    w.lock.locked.length = 0;

    await w.cancel.execute(new CancelPayerCardInvoicingCommand("le1", PAYER.companyId, "staff_2"));

    expect(w.lock.locked).toEqual([PAYER.companyId]);
    expect(w.store.rows).toHaveLength(1);
    expect(w.store.rows[0]).toMatchObject({ cancelledAt: NOW, cancelledByStaffId: "staff_2" });
    const fact = w.events.traced[1]?.journalFact();
    expect(fact?.type).toBe("payer.card_invoicing_cancelled");
    expect(fact?.payload).toEqual({
      subjectLabel: "Le Bistrot",
      legalEntity: { id: "le1", name: "La Folie Douce" },
      from: "per_period",
      to: "per_order",
      effectiveAt: paris("2026-11-01").toISOString(),
    });
    expect(
      await w.read.execute(new GetPayerCardInvoicingQuery("le1", PAYER.companyId)),
    ).toMatchObject({ grouping: "per_order", since: null, scheduled: null });
  });

  it("refuse d'annuler quand rien n'est programmé, et un compte inconnu", async () => {
    const w = world();
    await expect(
      w.cancel.execute(new CancelPayerCardInvoicingCommand("le1", PAYER.companyId, "s")),
    ).rejects.toThrow(NoScheduledCardInvoicingError);
    await expect(
      w.cancel.execute(new CancelPayerCardInvoicingCommand("le1", "ghost", "s")),
    ).rejects.toThrow(BillingPayerNotFoundError);
  });
});

describe("GetPayerCardInvoicingHandler", () => {
  it("lit le programmé ; un site lit le réglage de son principal, nommé", async () => {
    const w = world();
    await w.set.execute(toGrouped(PAYER.companyId));

    expect(await w.read.execute(new GetPayerCardInvoicingQuery("le1", SITE.companyId))).toEqual({
      legalEntityId: "le1",
      companyId: SITE.companyId,
      payerCompanyId: PAYER.companyId,
      followsPayer: { id: PAYER.companyId, name: PAYER.name },
      grouping: "per_order",
      since: null,
      scheduled: {
        grouping: "per_period",
        effectiveAt: paris("2026-11-01").toISOString(),
        reason: REASON,
      },
    });
  });

  it("404 pour une société ou un compte inconnus", async () => {
    const w = world();
    await expect(
      w.read.execute(new GetPayerCardInvoicingQuery("inconnue", PAYER.companyId)),
    ).rejects.toThrow(LegalEntityNotFoundError);
    await expect(w.read.execute(new GetPayerCardInvoicingQuery("le1", "ghost"))).rejects.toThrow(
      BillingPayerNotFoundError,
    );
  });
});
