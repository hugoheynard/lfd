import {
  CreditDuringCollectionError,
  InvoiceCollectionAmountError,
  InvoiceCollectionTransitionError,
  InvoiceSettlementNoteRequiredError,
} from "../../errors/invoice-collection-errors.js";
import { InvoiceCollection, type InvoiceCollectionStateName } from "../invoice-collection.js";

const AT = new Date("2026-10-02T09:00:00.000Z");
const LATER = new Date("2026-10-03T09:00:00.000Z");
const STAMP = { at: LATER, staffId: "staff_1" };

function due(): InvoiceCollection {
  return InvoiceCollection.await({
    invoiceId: "inv_1",
    invoiceNumber: "FA-1",
    amountCents: 19_800,
    issuedAt: AT,
  });
}

/** Une facture amenée dans chaque état par les gestes, jamais posée à la main. */
const IN_STATE: Readonly<Record<InvoiceCollectionStateName, () => InvoiceCollection>> = {
  due,
  excluded: () => after(due(), (it) => it.exclude("no_mandate", LATER)),
  batched: () => after(due(), (it) => it.batch("lot", 1, LATER)),
  collected: () => after(IN_STATE.batched(), (it) => it.collect(LATER)),
  returned: () => after(IN_STATE.collected(), (it) => it.bounce(LATER)),
  settled_otherwise: () => after(due(), (it) => it.settleOtherwise("chèque", STAMP)),
  settled_by_transfer: () => after(due(), (it) => it.settleByTransfer("vir", STAMP)),
  written_off: () => after(IN_STATE.returned(), (it) => it.writeOff(LATER)),
  nothing_due: () => after(due(), (it) => it.credited(19_800, LATER)),
};

function after(it: InvoiceCollection, gesture: (it: InvoiceCollection) => void): InvoiceCollection {
  gesture(it);
  return it;
}

const STATES = Object.keys(IN_STATE) as InvoiceCollectionStateName[];

/** Chaque geste, les états d'où il part, et celui où il arrive. */
const GESTURES: readonly {
  readonly name: string;
  readonly run: (it: InvoiceCollection) => void;
  readonly from: readonly InvoiceCollectionStateName[];
  readonly to: InvoiceCollectionStateName;
}[] = [
  { name: "batch", run: (it) => it.batch("l", 1, LATER), from: ["due", "excluded"], to: "batched" },
  {
    name: "exclude",
    run: (it) => it.exclude("in_house_payer", LATER),
    from: ["due", "excluded"],
    to: "excluded",
  },
  { name: "release", run: (it) => it.release(LATER), from: ["batched"], to: "due" },
  { name: "collect", run: (it) => it.collect(LATER), from: ["batched"], to: "collected" },
  {
    name: "releaseRejected",
    run: (it) => it.releaseRejected(LATER),
    from: ["collected"],
    to: "due",
  },
  { name: "bounce", run: (it) => it.bounce(LATER), from: ["collected"], to: "returned" },
  { name: "represent", run: (it) => it.represent(LATER), from: ["returned"], to: "due" },
  { name: "writeOff", run: (it) => it.writeOff(LATER), from: ["returned"], to: "written_off" },
  {
    name: "settleReturned",
    run: (it) => it.settleReturned("chèque", STAMP),
    from: ["returned"],
    to: "settled_otherwise",
  },
  {
    name: "settleOtherwise",
    run: (it) => it.settleOtherwise("chèque", STAMP),
    from: ["due", "excluded"],
    to: "settled_otherwise",
  },
  {
    name: "settleByTransfer",
    run: (it) => it.settleByTransfer("vir", STAMP),
    from: ["due", "excluded"],
    to: "settled_by_transfer",
  },
];

describe("l'encaissement d'une facture libre", () => {
  it("naît à prélever, hors de tout lot", () => {
    expect(due().toPersistence()).toMatchObject({
      state: "due",
      batchId: null,
      amountCents: 19_800,
      issuedAt: AT,
      updatedAt: AT,
    });
  });

  it.each([0, -1, 1.5])("refuse de naître pour %s centimes", (amountCents) => {
    expect(() =>
      InvoiceCollection.await({ invoiceId: "i", invoiceNumber: "FA-1", amountCents, issuedAt: AT }),
    ).toThrow(InvoiceCollectionAmountError);
  });

  describe.each(GESTURES)("$name", ({ run, from, to }) => {
    it.each(STATES)("depuis « %s »", (state) => {
      const invoice = IN_STATE[state]();
      if (from.includes(state)) {
        run(invoice);
        expect(invoice.stateName).toBe(to);
      } else {
        expect(() => run(invoice)).toThrow(InvoiceCollectionTransitionError);
        expect(invoice.stateName).toBe(state);
      }
    });
  });

  it.each(STATES)("« %s » ne porte que ce que son état demande", (state) => {
    const it_ = IN_STATE[state]().toPersistence();
    const inLine = ["batched", "collected", "returned"].includes(state);
    const settled = ["settled_otherwise", "settled_by_transfer"].includes(state);
    expect({
      line: it_.batchId !== null && it_.lineRank !== null,
      reason: it_.exclusionReason !== null,
      note: it_.settledNote !== null,
      signed: it_.settledByStaffId !== null,
      transfer: it_.bankTransferId !== null,
      nothing: it_.amountCents === 0,
    }).toEqual({
      line: inLine,
      reason: state === "excluded",
      note: state === "settled_otherwise",
      signed: settled,
      transfer: state === "settled_by_transfer",
      nothing: state === "nothing_due",
    });
  });

  it("refuse une note vide, et rogne la note gardée", () => {
    expect(() => due().settleOtherwise("  ", STAMP)).toThrow(InvoiceSettlementNoteRequiredError);
    expect(
      after(due(), (it) => it.settleOtherwise("  chèque 12 ", STAMP)).toPersistence().settledNote,
    ).toBe("chèque 12");
  });

  it("nomme la facture et son état dans le refus", () => {
    expect(() => IN_STATE.collected().represent(LATER)).toThrow(/FA-1 est prélevée/);
  });

  describe("un avoir", () => {
    it.each([
      ["due", true, true],
      ["due", false, false],
      ["excluded", true, true],
      ["excluded", false, false],
      ["batched", true, false],
      ["returned", true, false],
      ["collected", false, true],
      ["settled_otherwise", false, true],
      ["settled_by_transfer", false, true],
      ["written_off", false, true],
    ] as const)("« %s », total : %s → permis : %s", (state, total, allowed) => {
      const act = (): void => IN_STATE[state]().assertCreditable(total);
      if (allowed) {
        expect(act).not.toThrow();
      } else {
        expect(act).toThrow(CreditDuringCollectionError);
      }
    });

    it("partiel sur une facture prélevée : la banque la renvoie, on ne redébite que le reste", () => {
      const invoice = IN_STATE.collected();
      invoice.credited(5_000, LATER);
      invoice.bounce(LATER);
      invoice.represent(LATER);

      expect(invoice.toPersistence()).toMatchObject({ state: "due", amountCents: 14_800 });
    });

    it("total sur une facture prélevée : plus rien ne se redébite", () => {
      const invoice = IN_STATE.collected();
      invoice.credited(19_800, LATER);

      expect(invoice.toPersistence()).toMatchObject({
        state: "nothing_due",
        amountCents: 0,
        batchId: null,
      });
    });

    it("ne touche pas une facture réglée hors du prélèvement", () => {
      const invoice = IN_STATE.settled_by_transfer();
      invoice.credited(5_000, LATER);

      expect(invoice.toPersistence()).toMatchObject({
        state: "settled_by_transfer",
        amountCents: 19_800,
      });
    });
  });
});
