import type { NotifyService } from '../notify.service';
import { saveBlob } from '../shared/download/save-blob';
import type { IssuedInvoicesService } from './issued-invoices.service';

/**
 * **Télécharge le PDF/A-3 Factur-X d'une pièce émise** (plan
 * `facture-emise.md`), nommé d'après son numéro — le
 * geste commun de la fiche client, de la pièce en comptabilité et de la
 * facture libre (chacune lit le PDF sur sa route, sous son droit). Un échec
 * se dit par une notification ; la pièce reste lisible à l'écran.
 */
export async function downloadIssuedInvoicePdf(
  api: Pick<IssuedInvoicesService, 'document'>,
  notify: NotifyService,
  invoice: { readonly invoiceId: string; readonly number: string },
): Promise<void> {
  try {
    saveBlob(await api.document(invoice.invoiceId), `${invoice.number}.pdf`);
  } catch (error) {
    notify.error(
      error,
      `Le PDF de la pièce ${invoice.number} n’a pas pu être téléchargé. Réessayez dans un instant.`,
    );
  }
}
