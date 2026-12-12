import { addDays, instantToLocal } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import {
  InvoiceFontSource,
  type InvoiceDocument,
} from "../../../../../invoicing/channels/documents/index.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { SPECIMEN_QUOTE_SELLER } from "../../../application/document-specimens/specimen-period-quote.js";
import { ManualQuote } from "../../domain/entities/manual-quote.js";
import { calculateManualInvoice } from "../../domain/services/manual-invoice-calculation.js";
import {
  manualQuoteFileName,
  renderManualQuotePdf,
} from "../../domain/services/manual-quote-pdf.js";
import { ManualAmount } from "../../domain/value-objects/manual-amount.js";
import { GetManualQuoteSpecimenQuery } from "./get-manual-quote-specimen.query.js";

/** Le mot posé en travers du devis d'exemple. */
const SPECIMEN_WATERMARK = "EXEMPLE";
/** Le numéro imprimé : un rang qu'aucun devis réel n'atteindra. */
const SPECIMEN_NUMBER = "DV-EXPL-2026-999999";
const VALIDITY_DAYS = 30;

/**
 * **Rend le devis libre d'exemple** par le rendu même des devis
 * (`renderManualQuotePdf`), sur un devis construit par sa fabrique et des
 * montants calculés par l'arithmétique qui facture ; jamais rangé.
 */
@QueryHandler(GetManualQuoteSpecimenQuery)
export class GetManualQuoteSpecimenHandler implements IQueryHandler<
  GetManualQuoteSpecimenQuery,
  InvoiceDocument
> {
  constructor(
    private readonly clock: Clock,
    private readonly fonts: InvoiceFontSource,
  ) {}

  async execute(): Promise<InvoiceDocument> {
    const at = this.clock.now();
    const today = instantToLocal(at).day;
    const amounts = calculateManualInvoice({
      entries: [
        {
          kind: "group",
          heading: "EXEMPLE — Buffet du séminaire",
          lines: [
            {
              label: "Coffret de viennoiseries",
              quantityThousandths: 4_000,
              unitPriceMillicents: 2_400_000,
              vatRate: 5.5,
            },
            {
              label: "Café en grains, 1 kg",
              unitCode: "KGM",
              quantityThousandths: 2_000,
              unitPriceMillicents: 2_800_000,
              vatRate: 5.5,
            },
          ],
          discount: ManualAmount.percent(500),
        },
      ],
      deliveryCents: 2_500,
    });
    const quote = ManualQuote.draft({
      id: "specimen",
      number: SPECIMEN_NUMBER,
      content: {
        legalEntityId: "specimen",
        activityId: "specimen",
        buyer: { kind: "one_off_existing", oneOffBuyerId: "specimen" },
        buyerName: "EXEMPLE — Traiteur Martin",
        buyerKind: "one_off_business",
        payment: "transfer",
        deliveredOn: addDays(today, 7),
        deliveredUntil: addDays(today, 7),
        deliveryAddressLines: [],
        validUntil: addDays(today, VALIDITY_DAYS),
        entry: { entries: [] },
        amounts,
      },
      duplicatedFromId: null,
      staffId: "specimen",
      at,
      today,
    });
    const state = quote.toState();
    const bytes = await renderManualQuotePdf({
      quote: state,
      seller: SPECIMEN_QUOTE_SELLER,
      buyer: {
        name: state.buyerName,
        lines: ["SARL", "EXEMPLE — 4 place du Marché", "73000 Chambéry", "SIREN 999999999"],
      },
      fonts: await this.fonts.load(),
      watermark: SPECIMEN_WATERMARK,
    });
    return { bytes, fileName: `exemple-${manualQuoteFileName(state)}` };
  }
}
