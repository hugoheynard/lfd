import { triageJournal, type TriageFacts } from "../journal-triage.js";
import { journalPiece, SETTINGS } from "./ledger-fixtures.js";

const facts = (overrides: Partial<TriageFacts> = {}): TriageFacts => ({
  entityName: "Arcs",
  settings: SETTINGS,
  businessCodes: new Map(),
  purchaseAccounts: new Map(),
  cardAccounts: new Map(),
  ...overrides,
});

const company = (overrides = {}) =>
  journalPiece({
    buyerKind: "business",
    buyerSiren: "552100554",
    buyerName: "CHIRAC SAS",
    ...overrides,
  });

describe("triageJournal — le compte de chaque pièce, et ce qui est retenu", () => {
  it("une personne part au compte des particuliers, une société au compte commun", () => {
    const { ready } = triageJournal(
      [journalPiece(), company({ invoiceId: "inv_2", purchaseId: "pur_2" })],
      facts(),
    );
    expect(ready.map(({ account }) => account)).toEqual(["FEPART", "FEPRO"]);
  });

  it("la facture et son avoir portent le compte qui a encaissé la commande", () => {
    const { ready } = triageJournal(
      [
        journalPiece(),
        journalPiece({ invoiceId: "inv_2", kind: "credit_note" }),
        journalPiece({ invoiceId: "inv_3", purchaseId: "pur_3" }),
      ],
      facts({ cardAccounts: new Map([["pur_1", ["lfc-stripe"]]]) }),
    );
    expect(ready.map(({ lines }) => lines[0]?.channel)).toEqual(["stripe_lfc", "stripe_lfc", ""]);
  });

  it("une société à qui l'équipe a ouvert un compte part au sien", () => {
    const { ready } = triageJournal(
      [company()],
      facts({ businessCodes: new Map([["552100554", "FECHIRAC"]]) }),
    );
    expect(ready.map(({ account }) => account)).toEqual(["FECHIRAC"]);
  });

  it("l'avoir suit le compte figé de sa commande, même si la société a reçu son compte depuis", () => {
    const { ready, newPurchaseAccounts } = triageJournal(
      [company({ invoiceId: "inv_9", kind: "credit_note" })],
      facts({
        businessCodes: new Map([["552100554", "FECHIRAC"]]),
        purchaseAccounts: new Map([["pur_1", "FEPRO"]]),
      }),
    );
    expect(ready.map(({ account }) => account)).toEqual(["FEPRO"]);
    expect(newPurchaseAccounts).toEqual([]);
  });

  it("fixe le compte d'une commande une fois, à sa première pièce prête", () => {
    const { newPurchaseAccounts } = triageJournal(
      [journalPiece(), journalPiece({ invoiceId: "inv_2", kind: "credit_note" })],
      facts(),
    );
    expect(newPurchaseAccounts).toEqual([{ purchaseId: "pur_1", account: "FEPART" }]);
  });

  it("une pièce retenue ne bloque pas les autres, et ne fixe aucun compte", () => {
    const broken = journalPiece({ invoiceId: "inv_2", purchaseId: "pur_2", totalTtcCents: 1 });
    const { ready, blocked, newPurchaseAccounts } = triageJournal(
      [broken, journalPiece()],
      facts(),
    );
    expect(ready.map(({ piece }) => piece.invoiceId)).toEqual(["inv_1"]);
    expect(blocked.map(({ piece }) => piece.invoiceId)).toEqual(["inv_2"]);
    expect(newPurchaseAccounts.map(({ purchaseId }) => purchaseId)).toEqual(["pur_1"]);
  });

  it("sans réglages, tout est retenu avec le geste à faire", () => {
    const { ready, blocked } = triageJournal([journalPiece()], facts({ settings: null }));
    expect(ready).toEqual([]);
    expect(blocked[0]?.reasons).toEqual([expect.stringContaining("n'est pas réglé")]);
  });
});
