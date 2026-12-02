import { InvalidLegalEntityError } from "../../errors/accounting-errors.js";
import { InvoicePrefixIsFrozenError } from "../../errors/invoice-errors.js";
import { InvalidInvoicePaymentTermsError } from "../../errors/invoice-issuance-errors.js";
import { invoiceSellerFactsOf } from "../../services/entity-composition.js";
import { sellerBlockers } from "../../services/invoice-issuance-blockers.js";
import { InvoicePrefix } from "../../value-objects/invoice-prefix.js";
import { LegalAddress } from "../../value-objects/legal-address.js";
import { Siren } from "../../value-objects/siren.js";
import {
  InvoiceIssuerSettings,
  TRANSFER_DUE_DAYS_DEFAULT,
  TRANSFER_DUE_DAYS_MAX,
  TRANSFER_DUE_DAYS_MIN,
} from "../invoice-issuer-settings.js";
import { LegalEntity } from "../legal-entity.js";

/**
 * La facturation d'une entité (`invoice_issuer`, plan-legal-entities.md § 2.2) :
 * le préfixe, libre tant que rien n'est émis puis gelé ; l'échéance au
 * virement, de 1 à 45 jours ; les mentions de paiement.
 */

const NAME = "La Folie Douce";

function entity(): LegalEntity {
  return LegalEntity.declare({
    id: "le1",
    name: NAME,
    legalForm: "SAS",
    siren: Siren.create("552100554"),
    address: LegalAddress.create({
      line1: "12 rue du Fournil",
      line2: "",
      postalCode: "73000",
      city: "Chambéry",
      countryCode: "FR",
    }),
    rcs: "Chambéry B 552 100 554",
    shareCapitalCents: 1_000_000,
    vatNumber: "FR89552100554",
  });
}

/** La même facturation relue après une première pièce émise sous `prefix`. */
function afterFirstInvoice(prefix: string): InvoiceIssuerSettings {
  return InvoiceIssuerSettings.reconstitute({
    ...InvoiceIssuerSettings.openFor("le1").toPersistence(),
    invoicePrefix: prefix,
    invoicesIssued: true,
  });
}

describe("InvoiceIssuerSettings — à l'ouverture", () => {
  it("naît sans préfixe, mentions vides, échéance à 15 jours, version 0, rien d'émis", () => {
    expect(InvoiceIssuerSettings.openFor("le1").toPersistence()).toEqual({
      legalEntityId: "le1",
      invoicePrefix: null,
      invoiceLatePenaltyRateBasisPoints: null,
      invoiceRecoveryIndemnityCents: null,
      invoiceEarlyPaymentDiscount: null,
      transferDueDaysAfterIssue: TRANSFER_DUE_DAYS_DEFAULT,
      version: 0,
      invoicesIssued: false,
    });
    expect(TRANSFER_DUE_DAYS_DEFAULT).toBe(15);
  });

  it("composée avec la société, la fiche dit qu'elle ne peut pas émettre sans préfixe", () => {
    const facts = invoiceSellerFactsOf(entity(), InvoiceIssuerSettings.openFor("le1"));
    expect(facts.invoicePrefix).toBeNull();
    expect(facts.name).toBe(NAME);
    expect(sellerBlockers(facts).map((b) => b.code)).toContain("invoice_prefix_missing");
  });
});

describe("InvoiceIssuerSettings — le préfixe de numéro", () => {
  it("se pose et se change librement tant que rien n'est émis", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    expect(issuer.setInvoicePrefix(InvoicePrefix.create("LFD"), NAME)).toBe(true);
    expect(issuer.setInvoicePrefix(InvoicePrefix.create("LFC"), NAME)).toBe(true);
    expect(issuer.toPersistence().invoicePrefix).toBe("LFC");
    expect(invoiceSellerFactsOf(entity(), issuer).invoicePrefix).toBe("LFC");
    expect(issuer.invoicePrefixFrozen).toBe(false);
  });

  it("une saisie rejouée n'est pas un changement", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    issuer.setInvoicePrefix(InvoicePrefix.create("LFD"), NAME);
    expect(issuer.setInvoicePrefix(InvoicePrefix.create("lfd"), NAME)).toBe(false);
  });

  it("gelé dès la première pièce : un autre préfixe est refusé en nommant l'entité", () => {
    const issuer = afterFirstInvoice("LFD");
    expect(issuer.invoicePrefixFrozen).toBe(true);
    expect(() => issuer.setInvoicePrefix(InvoicePrefix.create("XYZ"), NAME)).toThrow(
      InvoicePrefixIsFrozenError,
    );
    expect(() => issuer.setInvoicePrefix(InvoicePrefix.create("XYZ"), NAME)).toThrow(
      /déjà émis des factures numérotées FA-LFD-…/u,
    );
    expect(issuer.toPersistence().invoicePrefix).toBe("LFD");
  });

  it("gelé, le même préfixe rejoué passe sans rien écrire", () => {
    expect(afterFirstInvoice("LFD").setInvoicePrefix(InvoicePrefix.create("LFD"), NAME)).toBe(
      false,
    );
  });

  it("relit son préfixe en le revalidant : une ligne écrite à la main est refusée", () => {
    expect(() =>
      InvoiceIssuerSettings.reconstitute({
        ...InvoiceIssuerSettings.openFor("le1").toPersistence(),
        invoicePrefix: "lf1",
      }),
    ).toThrow(/Préfixe de numéro de facture/u);
  });
});

describe("InvoiceIssuerSettings — l'échéance des factures au virement", () => {
  it("accepte les deux bornes, 1 et 45 jours", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    expect(issuer.setTransferDueDays(TRANSFER_DUE_DAYS_MIN)).toBe(true);
    expect(issuer.transferDueDaysAfterIssue).toBe(1);
    expect(issuer.setTransferDueDays(TRANSFER_DUE_DAYS_MAX)).toBe(true);
    expect(issuer.toPersistence().transferDueDaysAfterIssue).toBe(45);
  });

  it("refuse 0, 46, un négatif et un fractionnaire, en nommant le réglage et les bornes", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    expect(() => issuer.setTransferDueDays(0)).toThrow(InvalidLegalEntityError);
    expect(() => issuer.setTransferDueDays(46)).toThrow(/au plus 45 jours/u);
    expect(() => issuer.setTransferDueDays(-5)).toThrow(InvalidLegalEntityError);
    expect(() => issuer.setTransferDueDays(10.5)).toThrow(/entier/u);
    expect(() => issuer.setTransferDueDays(46)).toThrow(/virement/u);
    expect(issuer.transferDueDaysAfterIssue).toBe(15);
  });

  it("une saisie rejouée n'est pas un changement", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    expect(issuer.setTransferDueDays(15)).toBe(false);
    expect(issuer.setTransferDueDays(30)).toBe(true);
    expect(issuer.setTransferDueDays(30)).toBe(false);
  });
});

describe("InvoiceIssuerSettings — les mentions de paiement et la version", () => {
  const TERMS = {
    latePenaltyRateBasisPoints: 1_000,
    recoveryIndemnityCents: 4_000,
    earlyPaymentDiscount: "Pas d'escompte pour paiement anticipé.",
  };

  it("se règlent une fois ; rejouées, elles ne changent rien", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    expect(issuer.setInvoicePaymentTerms(TERMS)).toBe(true);
    expect(issuer.setInvoicePaymentTerms(TERMS)).toBe(false);
    expect(issuer.toPersistence()).toMatchObject({
      invoiceLatePenaltyRateBasisPoints: 1_000,
      invoiceRecoveryIndemnityCents: 4_000,
    });
  });

  it("refuse une valeur hors bornes sans toucher aux mentions en place", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    issuer.setInvoicePaymentTerms(TERMS);
    expect(() =>
      issuer.setInvoicePaymentTerms({ ...TERMS, latePenaltyRateBasisPoints: 0 }),
    ).toThrow(InvalidInvoicePaymentTermsError);
    expect(issuer.paymentTerms.latePenaltyRateBasisPoints).toBe(1_000);
  });

  it("composée avec la société, rend les faits vendeur à plat, archivage compris", () => {
    const archived = entity();
    archived.archive(new Date("2026-09-01T10:00:00.000Z"));
    expect(invoiceSellerFactsOf(archived, InvoiceIssuerSettings.openFor("le1"))).toMatchObject({
      legalEntityId: "le1",
      name: NAME,
      archived: true,
    });
  });

  it("prend la version suivante quand le dépôt l'a écrite", () => {
    const issuer = InvoiceIssuerSettings.openFor("le1");
    issuer.persistedAsNextVersion();
    expect(issuer.version).toBe(1);
  });
});
