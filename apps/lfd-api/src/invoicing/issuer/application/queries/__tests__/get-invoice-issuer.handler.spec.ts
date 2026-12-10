import {
  declaredEntity,
  FixedIdentities,
} from "../../../../../legal-entities/channels/__tests__/printable-identity-doubles.js";
import {
  InvoiceIssuerMissingError,
  LegalEntityNotFoundError,
} from "../../../../channels/issuer/index.js";
import {
  IssuerSettings,
  type IssuerSettingsRecord,
} from "../../../../channels/readings/issuer-settings.js";
import { InvoiceIssuerSettings } from "../../../domain/entities/invoice-issuer-settings.js";
import { GetInvoiceIssuerHandler } from "../get-invoice-issuer.handler.js";
import { GetInvoiceIssuerQuery } from "../get-invoice-issuer.query.js";

/** La lecture du bloc, garnie par le test ; elle retient les lots demandés. */
class FixedIssuerSettings extends IssuerSettings {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly records: readonly IssuerSettingsRecord[]) {
    super();
  }

  of(legalEntityIds: readonly string[]): Promise<readonly IssuerSettingsRecord[]> {
    this.asked.push(legalEntityIds);
    return Promise.resolve(
      this.records.filter((record) => legalEntityIds.includes(record.legalEntityId)),
    );
  }
}

function recordOf(overrides: Partial<IssuerSettingsRecord> = {}): IssuerSettingsRecord {
  return {
    ...InvoiceIssuerSettings.openFor("le1").toPersistence(),
    invoicesIssued: false,
    ...overrides,
  };
}

function handlerWith(records: readonly IssuerSettingsRecord[], withEntity = true) {
  const entities = withEntity ? new FixedIdentities(declaredEntity()) : new FixedIdentities();
  const settings = new FixedIssuerSettings(records);
  return { handler: new GetInvoiceIssuerHandler(entities, settings), settings };
}

describe("GetInvoiceIssuerHandler", () => {
  it("rend les mentions, le préfixe, son gel et l'échéance tels que la lecture les garde", async () => {
    const { handler, settings } = handlerWith([
      recordOf({
        invoicePrefix: "LFD",
        invoiceLatePenaltyRateBasisPoints: 1_415,
        invoiceRecoveryIndemnityCents: 4_000,
        invoiceEarlyPaymentDiscount: "néant",
        transferDueDaysAfterIssue: 30,
        invoicesIssued: true,
      }),
    ]);

    const view = await handler.execute(new GetInvoiceIssuerQuery("le1"));

    expect(view).toEqual({
      legalEntityId: "le1",
      invoicePaymentTerms: {
        latePenaltyRateBasisPoints: 1_415,
        recoveryIndemnityCents: 4_000,
        earlyPaymentDiscount: "néant",
      },
      invoicePrefix: "LFD",
      invoicePrefixFrozen: true,
      transferDueDaysAfterIssue: 30,
    });
    expect(settings.asked).toEqual([["le1"]]);
  });

  it("rend une entité fraîche : rien à imprimer, préfixe à poser et modifiable", async () => {
    const { handler } = handlerWith([recordOf()]);

    const view = await handler.execute(new GetInvoiceIssuerQuery("le1"));

    expect(view.invoicePrefix).toBeNull();
    expect(view.invoicePrefixFrozen).toBe(false);
    expect(view.invoicePaymentTerms).toEqual({
      latePenaltyRateBasisPoints: null,
      recoveryIndemnityCents: null,
      earlyPaymentDiscount: null,
    });
  });

  it("refuse en 404 une société inconnue, sans lire l'émetteur", async () => {
    const { handler, settings } = handlerWith([recordOf()], false);

    await expect(handler.execute(new GetInvoiceIssuerQuery("le1"))).rejects.toBeInstanceOf(
      LegalEntityNotFoundError,
    );
    expect(settings.asked).toEqual([]);
  });

  it("nomme l'émetteur manquant d'une société qui existe", async () => {
    const { handler } = handlerWith([]);

    await expect(handler.execute(new GetInvoiceIssuerQuery("le1"))).rejects.toBeInstanceOf(
      InvoiceIssuerMissingError,
    );
  });
});
