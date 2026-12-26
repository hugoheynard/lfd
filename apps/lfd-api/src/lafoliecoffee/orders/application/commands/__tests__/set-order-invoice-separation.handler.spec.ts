import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { KnownInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { InvoiceSeparationAlreadyEngagedError } from "../../../domain/errors/invoice-separation-errors.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import { ORDER_INVOICE_SEPARATION_CHANGED } from "../../../domain/events/order-invoice-separation-changed.event.js";
import { GetOrderInvoiceSeparationHandler } from "../../queries/get-order-invoice-separation.handler.js";
import { GetOrderInvoiceSeparationQuery } from "../../queries/get-order-invoice-separation.query.js";
import { SetOrderInvoiceSeparationCommand } from "../set-order-invoice-separation.command.js";
import { SetOrderInvoiceSeparationHandler } from "../set-order-invoice-separation.handler.js";
import { FixedCommitmentTerms } from "./commitment-doubles.js";
import { RecordingDurable } from "./durable-doubles.js";
import {
  FixedPeriods,
  MemorySeparations,
  StandingEngagement,
  StandingQuotes,
} from "./invoice-separation-doubles.js";

/**
 * « Facturer à part » — l'orchestration, ports doublés à la main : les verrous
 * d'abord, la comptabilité relue sous eux, puis l'écriture et son fait
 * ensemble ; et la carte de la fiche, qui juge par la même règle.
 */
function harness(inHouse: readonly string[] = []) {
  const log: string[] = [];
  const separations = new MemorySeparations(log);
  const engagement = new StandingEngagement(log);
  const quoted = new StandingQuotes();
  const terms = new FixedCommitmentTerms();
  const payers = new KnownInHousePayers(inHouse);
  const durable = new RecordingDurable();
  const periods = new FixedPeriods("du 1er au 31 octobre 2026");
  const set = new SetOrderInvoiceSeparationHandler(
    separations,
    engagement,
    quoted,
    terms,
    payers,
    durable,
    new FixedIdGenerator("sep"),
    new DirectUnitOfWork(),
  );
  const get = new GetOrderInvoiceSeparationHandler(
    separations,
    engagement,
    quoted,
    terms,
    payers,
    periods,
  );
  return {
    log,
    separations,
    engagement,
    quoted,
    durable,
    periods,
    put: (separate: boolean) =>
      set.execute(new SetOrderInvoiceSeparationCommand("o_1", "staff_1", separate)),
    view: () => get.execute(new GetOrderInvoiceSeparationQuery("o_1")),
  };
}

describe("SetOrderInvoiceSeparationHandler", () => {
  it("met à part la commande et son complément, sous verrou, avec un seul fait", async () => {
    const h = harness();

    await h.put(true);

    expect(h.log).toEqual(["lock", "engagement:o_1", "engagement:s_1", "save"]);
    expect([...h.separations.marks]).toEqual([
      ["o_1", "o_1"],
      ["s_1", "o_1"],
    ]);
    expect(h.durable.facts).toEqual([
      {
        type: ORDER_INVOICE_SEPARATION_CHANGED,
        key: `${ORDER_INVOICE_SEPARATION_CHANGED}:o_1:sep_000001`,
        payload: {
          changeId: "sep_000001",
          orderId: "o_1",
          orderNumber: "ORD-1",
          placedByUserId: "usr_1",
          changedByStaffId: "staff_1",
          separate: true,
          followingOrderIds: ["s_1"],
        },
      },
    ]);
  });

  it("rejouée, elle ne réécrit rien et ne journalise rien", async () => {
    const h = harness();
    await h.put(true);

    await h.put(true);

    expect(h.log.filter((step) => step === "save")).toHaveLength(1);
    expect(h.durable.facts).toHaveLength(1);
  });

  it("l'émission a gagné le verrou : refusée, rien écrit", async () => {
    const h = harness();
    h.engagement.of.set("s_1", {
      kind: "invoiced",
      invoiceNumber: "FA-LFD-000012",
      issuedOn: "2026-10-31",
    });

    await expect(h.put(true)).rejects.toThrow(InvoiceSeparationAlreadyEngagedError);
    expect(h.separations.marks.get("o_1")).toBeNull();
    expect(h.durable.facts).toEqual([]);
  });

  it("commande inconnue : 404, au geste comme à la lecture", async () => {
    const h = harness();
    h.separations.known = false;

    await expect(h.put(true)).rejects.toThrow(OrderNotFoundError);
    await expect(h.view()).rejects.toThrow(OrderNotFoundError);
  });
});

describe("GetOrderInvoiceSeparationHandler", () => {
  it("pas encore facturée : sa facture, la période prévue, et aucun refus", async () => {
    const h = harness();
    await h.put(true);

    expect(await h.view()).toEqual({
      concerned: true,
      separateOrder: { orderId: "o_1", orderNumber: "ORD-1" },
      refusal: null,
      expectedPeriodLabel: "du 1er au 31 octobre 2026",
      invoiceNumber: null,
    });
  });

  it("facturée : le numéro, le refus en clair, et plus de période prévue", async () => {
    const h = harness();
    h.engagement.of.set("o_1", {
      kind: "invoiced",
      invoiceNumber: "FA-LFD-000012",
      issuedOn: "2026-10-31",
    });

    expect(await h.view()).toMatchObject({
      concerned: true,
      separateOrder: null,
      refusal: expect.stringContaining("FA-LFD-000012") as unknown,
      expectedPeriodLabel: null,
      invoiceNumber: "FA-LFD-000012",
    });
  });

  it("payeur maison : la carte ne s'affiche pas", async () => {
    const h = harness(["co_1"]);

    expect(await h.view()).toEqual({
      concerned: false,
      separateOrder: null,
      refusal: null,
      expectedPeriodLabel: null,
      invoiceNumber: null,
    });
  });
});
