import type { Buffer } from "node:buffer";

import { Injectable } from "@nestjs/common";

import type { InvoiceBuyer } from "../../../../invoicing/channels/body/index.js";
import { InvoiceFontSource } from "../../../../invoicing/channels/documents/index.js";
import { CustomerDocumentStore } from "../../../../platform/storage/customer-document-store.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { StatementBuyerReader } from "../../domain/ports/statement-buyer.reader.js";
import type { ManualQuoteState } from "../domain/entities/manual-quote.js";
import { ManualQuoteSellerMissingError } from "../domain/errors/manual-quote-errors.js";
import { OneOffBuyersReader } from "../domain/ports/one-off-buyer.repository.js";
import { oneOffInvoiceBuyer } from "../domain/services/one-off-invoice-buyer.js";
import {
  manualQuoteDocumentKey,
  manualQuoteFileName,
  renderManualQuotePdf,
  type ManualQuotePrintedBuyer,
  type ManualQuoteSeller,
} from "../domain/services/manual-quote-pdf.js";

/** Le document d'un devis tel que l'e-mail le joint : rangé, désigné par sa clé. */
export interface ManualQuoteDocument {
  readonly fileName: string;
  readonly key: string;
  readonly sellerName: string;
}

/**
 * **Le PDF d'un devis libre** (`plan-facture-libre.md`, § 2.6) : rendu par
 * les briques de la facture, rangé au stockage des pièces client sous
 * `manual-quotes/<société>/<numéro>-r<révision>.pdf`, une fois par révision.
 *
 * `ensure` RANGE (l'envoi de l'e-mail, hors transaction : le stockage est un
 * appel réseau) ; `bytesOf` LIT — le rangé s'il existe, sinon un rendu en
 * mémoire qui n'écrit rien (la route du PDF est une lecture).
 */
@Injectable()
export class ManualQuoteDocuments {
  constructor(
    private readonly entities: LegalEntityReader,
    private readonly companies: StatementBuyerReader,
    private readonly oneOffs: OneOffBuyersReader,
    private readonly fonts: InvoiceFontSource,
    private readonly kept: CustomerDocumentStore,
  ) {}

  /** @throws {ManualQuoteSellerMissingError} la société du devis est introuvable. */
  async ensure(quote: ManualQuoteState): Promise<ManualQuoteDocument> {
    const seller = await this.sellerOf(quote.legalEntityId);
    const document = {
      fileName: manualQuoteFileName(quote),
      key: manualQuoteDocumentKey(quote),
      sellerName: seller.name,
    };
    if ((await this.kept.readIfPresent(document.key)) === null) {
      const bytes = await this.render(quote, seller);
      await this.kept.save(document.key, { bytes, contentType: "application/pdf" });
    }
    return document;
  }

  /** Les octets du PDF : l'exemplaire rangé, ou un rendu qui n'écrit rien. */
  async bytesOf(quote: ManualQuoteState): Promise<{ fileName: string; bytes: Buffer }> {
    const fileName = manualQuoteFileName(quote);
    const kept = await this.kept.readIfPresent(manualQuoteDocumentKey(quote));
    if (kept !== null) {
      return { fileName, bytes: kept };
    }
    return { fileName, bytes: await this.render(quote, await this.sellerOf(quote.legalEntityId)) };
  }

  private async render(quote: ManualQuoteState, seller: ManualQuoteSeller): Promise<Buffer> {
    return renderManualQuotePdf({
      quote,
      seller,
      buyer: await this.buyerOf(quote),
      fonts: await this.fonts.load(),
    });
  }

  /** L'acheteur relu : la fiche du client, ou le ponctuel ; le nom gardé à défaut. */
  private async buyerOf(quote: ManualQuoteState): Promise<ManualQuotePrintedBuyer> {
    let buyer: InvoiceBuyer | undefined;
    if (quote.buyer.kind === "company") {
      buyer = (await this.companies.buyersOf([quote.buyer.companyId])).get(quote.buyer.companyId);
    } else {
      const [state] = await this.oneOffs.byIds([quote.buyer.oneOffBuyerId]);
      buyer = state === undefined ? undefined : oneOffInvoiceBuyer(state);
    }
    if (buyer === undefined) {
      return { name: quote.buyerName, lines: [] };
    }
    return {
      name: buyer.name,
      lines: [
        buyer.legalForm,
        ...buyer.billingAddressLines,
        ...(buyer.siren === "" ? [] : [`SIREN ${buyer.siren}`]),
        ...(buyer.vatNumber === "" ? [] : [`TVA ${buyer.vatNumber}`]),
      ].filter((line) => line !== ""),
    };
  }

  private async sellerOf(legalEntityId: string): Promise<ManualQuoteSeller> {
    const entity = await this.entities.byId(legalEntityId);
    if (entity === null) {
      throw new ManualQuoteSellerMissingError(legalEntityId);
    }
    return {
      name: entity.name,
      legalForm: entity.legalForm,
      siren: entity.siren,
      vatNumber: entity.vatNumber,
      addressLines: [
        entity.addressLine1,
        ...(entity.addressLine2 === "" ? [] : [entity.addressLine2]),
        `${entity.postalCode} ${entity.city}`,
      ],
    };
  }
}
