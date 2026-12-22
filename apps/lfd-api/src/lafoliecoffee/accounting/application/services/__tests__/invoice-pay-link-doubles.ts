import {
  type OpenedPayLink,
  type PayLinkRequest,
  PayLinks,
  type SubjectPayLinkUrl,
} from "../../../../../payment/channels/requests/index.js";
import type { CardSubject } from "../../../../../payment/channels/subjects/index.js";
import {
  InvoiceCardSettlements,
  type InvoiceCardSettlementRecord,
} from "../../../../../invoicing/channels/readings/index.js";
import { InvoiceCardLinks } from "../invoice-card-links.js";
import { InvoicePayLinkOpener } from "../invoice-pay-link-opener.js";

/**
 * La porte des liens, sans base, avec la règle du bloc `payment` : un sujet
 * n'a qu'un lien vivant — rouvrir rend le même. `opened` garde chaque appel,
 * `live` les liens vivants.
 */
export class RecordingInvoicePayLinks extends PayLinks {
  readonly opened: { readonly subject: CardSubject; readonly request: PayLinkRequest }[] = [];
  readonly live = new Map<string, string>();

  open(subject: CardSubject, request: PayLinkRequest): Promise<OpenedPayLink> {
    this.opened.push({ subject, request });
    const key = keyOf(subject);
    const url =
      this.live.get(key) ?? `https://app.lfc.test/payer/tok_${String(this.live.size + 1)}`;
    this.live.set(key, url);
    return Promise.resolve({ linkId: `paylink_${subject.id}`, url });
  }

  revoke(subject: CardSubject): Promise<boolean> {
    return Promise.resolve(this.live.delete(keyOf(subject)));
  }

  urlOf(subject: CardSubject): Promise<string | null> {
    return Promise.resolve(this.live.get(keyOf(subject)) ?? null);
  }

  urlsOf(subjects: readonly CardSubject[]): Promise<readonly SubjectPayLinkUrl[]> {
    return Promise.resolve(
      subjects.flatMap((subject) => {
        const url = this.live.get(keyOf(subject));
        return url === undefined ? [] : [{ subject, url }];
      }),
    );
  }
}

/** L'ouvreur des liens de facture sur une porte enregistreuse. */
export function recordingPayLinkOpener(links = new RecordingInvoicePayLinks()): {
  readonly opener: InvoicePayLinkOpener;
  readonly links: RecordingInvoicePayLinks;
} {
  return { opener: new InvoicePayLinkOpener(links), links };
}

function keyOf(subject: CardSubject): string {
  return `${subject.type}:${subject.id}`;
}

/** Le registre des règlements par carte, en mémoire : `settled` dit quelles factures son lien a réglées. */
export class FixedCardSettlements extends InvoiceCardSettlements {
  readonly settled = new Map<string, InvoiceCardSettlementRecord>();

  of(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceCardSettlementRecord>> {
    return Promise.resolve(
      new Map(
        invoiceIds.flatMap((id) => {
          const record = this.settled.get(id);
          return record === undefined ? [] : [[id, record] as const];
        }),
      ),
    );
  }
}

/** Les lectures carte d'une page, sur des doublés : aucun règlement, aucun lien, par défaut. */
export function invoiceCardLinks(
  settlements = new FixedCardSettlements(),
  links = new RecordingInvoicePayLinks(),
): InvoiceCardLinks {
  return new InvoiceCardLinks(settlements, links);
}
