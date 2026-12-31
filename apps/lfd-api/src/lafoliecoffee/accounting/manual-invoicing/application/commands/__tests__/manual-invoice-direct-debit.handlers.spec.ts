import { BUYER } from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { mandate } from "../../../../domain/services/__tests__/collection-fixtures.js";
import { CreditDuringCollectionError } from "../../../../domain/errors/invoice-collection-errors.js";
import { OnAccountDirectDebitPayerError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import { CreditManualInvoiceCommand } from "../credit-manual-invoice.command.js";
import { IssueManualInvoiceCommand } from "../issue-manual-invoice.command.js";
import { ENTITY, manualWorld, NOW, TODAY } from "./manual-invoice-doubles.js";

/** « Au compte » pour un client prélevé. L'horloge est au 11 décembre 2026 ; il est au mois. */
const COMPANY = BUYER.companyId;

function prepared() {
  const w = manualWorld();
  w.settings.directDebitOpen = true;
  w.mandates.mandates = [mandate(COMPANY, { creditorId: ENTITY, reference: "RUM-7" })];
  let key = 0;
  const nextKey = (): string => `cle-${String((key += 1))}`;
  const issue = (): Promise<string> =>
    w.handler.execute(
      new IssueManualInvoiceCommand(
        {
          legalEntityId: ENTITY,
          buyer: { kind: "company", companyId: COMPANY },
          activityId: "btob-sales-pf",
          deliveredOn: TODAY,
          payment: { choice: "on_account" },
          entries: [
            {
              kind: "line",
              line: {
                label: "Buffet",
                quantityThousandths: 1_000,
                unitPriceMillicents: 18_000_000,
                vatRate: 10,
              },
            },
          ],
        },
        "staff_1",
        nextKey(),
      ),
    );
  const credit = (
    invoiceId: string,
    payload: { total: true } | { amountCents: number },
  ): Promise<string> =>
    w.credit.execute(
      new CreditManualInvoiceCommand(
        invoiceId,
        { ...payload, reason: "Buffet annulé" },
        "staff_1",
        nextKey(),
      ),
    );
  return { ...w, issue, creditOf: credit };
}

describe("« au compte » pour un client prélevé", () => {
  it("émet la facture, au jour du prochain prélèvement du client, et ouvre son suivi", async () => {
    const w = prepared();

    const id = await w.issue();

    // La clôture du 1er janvier 2027, plus 14 jours : le vendredi 15.
    expect(w.invoices.inserted[0]?.toState()).toMatchObject({
      paymentMeans: { code: "59", mandateReference: "RUM-7" },
      dueOn: "2027-01-15",
    });
    expect(w.collections.saved.get(id)?.toPersistence()).toMatchObject({
      state: "due",
      amountCents: 19_800,
      issuedAt: NOW,
    });
  });

  it.each([
    [
      "le réglage est fermé",
      "closed",
      (w: ReturnType<typeof prepared>): void => {
        w.settings.directDebitOpen = false;
      },
    ],
    [
      "aucun mandat ici",
      "no_mandate",
      (w: ReturnType<typeof prepared>): void => {
        w.mandates.mandates = [mandate(COMPANY, { creditorId: "le_autre" })];
      },
    ],
    [
      "son mandat est ponctuel",
      "no_mandate",
      (w: ReturnType<typeof prepared>): void => {
        w.mandates.mandates = [mandate(COMPANY, { creditorId: ENTITY, paymentType: "one_off" })];
      },
    ],
    [
      "une autre société règle ses factures",
      "follows_principal",
      (w: ReturnType<typeof prepared>): void => {
        w.candidates.follows = [
          {
            companyId: COMPANY,
            payerId: "c_groupe",
            payerName: "Le Groupe",
            validFrom: new Date(0),
            validTo: null,
          },
        ];
      },
    ],
  ] as const)("refuse quand %s, sans rien émettre", async (_case, refusal, arrange) => {
    const w = prepared();
    arrange(w);

    const refused: unknown = await w.issue().catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(OnAccountDirectDebitPayerError);
    expect(refused).toMatchObject({ refusal });
    expect(w.invoices.inserted).toEqual([]);
    expect(w.collections.saved.size).toBe(0);
  });

  it("un avoir total la sort du prélèvement ; un avoir partiel est refusé avant son numéro", async () => {
    const w = prepared();
    const id = await w.issue();

    await expect(w.creditOf(id, { amountCents: 5_000 })).rejects.toThrow(
      CreditDuringCollectionError,
    );
    expect(w.invoices.inserted).toHaveLength(1);

    await w.creditOf(id, { total: true });
    expect(w.collections.saved.get(id)?.toPersistence()).toMatchObject({
      state: "nothing_due",
      amountCents: 0,
    });
  });
});
