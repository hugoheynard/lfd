import {
  declaredEntity,
  type DeclaredEntity,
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

function handlerWith(
  records: readonly IssuerSettingsRecord[],
  withEntity = true,
  entity: DeclaredEntity = declaredEntity(),
) {
  const entities = withEntity ? new FixedIdentities(entity) : new FixedIdentities();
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
      missingToInvoice: [
        "La fiche de l'entité « La Folie Douce » est incomplète (le RCS, le numéro de TVA " +
          "intracommunautaire) : la compléter dans Comptabilité › Entités juridiques.",
      ],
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

  describe("ce qui manque pour facturer", () => {
    const complete = declaredEntity({
      rcs: "RCS Chambéry 552 100 554",
      vatNumber: "FR40552100554",
    });
    const settled = {
      invoicePrefix: "LFD",
      invoiceLatePenaltyRateBasisPoints: 1_415,
      invoiceRecoveryIndemnityCents: 4_000,
      invoiceEarlyPaymentDiscount: "néant",
    };

    it("ne nomme rien quand l'identité, les mentions et le préfixe sont posés", async () => {
      const { handler } = handlerWith([recordOf(settled)], true, complete);

      const view = await handler.execute(new GetInvoiceIssuerQuery("le1"));

      expect(view.missingToInvoice).toEqual([]);
    });

    it("nomme le préfixe absent, avec le geste qui le pose", async () => {
      const { handler } = handlerWith(
        [recordOf({ ...settled, invoicePrefix: null })],
        true,
        complete,
      );

      const view = await handler.execute(new GetInvoiceIssuerQuery("le1"));

      expect(view.missingToInvoice).toEqual([
        "L'entité « La Folie Douce » n'a pas de préfixe de numéro de facture : le poser " +
          "sur sa fiche (Comptabilité › Entités juridiques), carte « Numérotation des factures ». " +
          "Il ne se change plus après la première facture.",
      ]);
    });

    it("nomme l'identité incomplète, champ par champ", async () => {
      const { handler } = handlerWith([recordOf(settled)], true, { ...complete, rcs: "" });

      const view = await handler.execute(new GetInvoiceIssuerQuery("le1"));

      expect(view.missingToInvoice).toEqual([
        "La fiche de l'entité « La Folie Douce » est incomplète (le RCS) : " +
          "la compléter dans Comptabilité › Entités juridiques.",
      ]);
    });
  });
});
