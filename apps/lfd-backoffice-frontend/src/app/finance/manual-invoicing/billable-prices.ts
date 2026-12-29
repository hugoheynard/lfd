import { signal } from '@angular/core';
import type {
  BillableArticlePricesView,
  PriceCompanyArticlesPayload,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';

import { millicentsField } from '../../commercial/tarification/grille/price-field';
import type { BillableBuyer } from './billable-articles.service';
import { thousandthsOf, type DraftEntry, type DraftLine } from './manual-invoice-draft';

/** Le temps laissé à la frappe avant de redemander les prix. */
export const PRICES_DELAY_MS = 400;

type AskedLines = PriceCompanyArticlesPayload['lines'];
type Price = BillableArticlePricesView['prices'][number];

function linesOf(entries: readonly DraftEntry[]): readonly DraftLine[] {
  return entries.flatMap((entry) => (entry.kind === 'line' ? [entry.line] : entry.group.lines));
}

/** Les lignes au prix de l'acheteur, à leur quantité ; une quantité illisible attend. */
export function askedLinesOf(entries: readonly DraftEntry[]): AskedLines {
  return linesOf(entries).flatMap((line) => {
    const quantityThousandths = thousandthsOf(line.quantity);
    return line.catalogue?.priceOrigin !== 'buyer' || quantityThousandths === null
      ? []
      : [{ reference: line.catalogue.reference, quantityThousandths }];
  });
}

/** Une ligne au prix de l'acheteur reprend le prix rendu ; toute autre reste telle quelle. */
function withPrice(line: DraftLine, prices: ReadonlyMap<string, Price>): DraftLine {
  if (line.catalogue?.priceOrigin !== 'buyer') {
    return line;
  }
  const price = prices.get(line.catalogue.reference);
  if (price === undefined) {
    return line;
  }
  return price.status === 'priced'
    ? {
        ...line,
        unitPrice: millicentsField(price.unitPriceMillicents),
        unitCode: price.unitCode,
        vatRate: price.vatRatePercent,
        priceNote: null,
      }
    : {
        ...line,
        catalogue: { ...line.catalogue, priceOrigin: 'manual' },
        priceNote: price.reason,
      };
}

export function withPrices(
  entries: readonly DraftEntry[],
  answer: BillableArticlePricesView,
): readonly DraftEntry[] {
  const prices = new Map(answer.prices.map((price) => [price.reference, price]));
  return entries.map((entry) =>
    entry.kind === 'line'
      ? { kind: 'line', line: withPrice(entry.line, prices) }
      : {
          kind: 'group',
          group: {
            ...entry.group,
            lines: entry.group.lines.map((line) => withPrice(line, prices)),
          },
        },
  );
}

/**
 * **Les prix de l'acheteur, redemandés quand la saisie change**
 * (`plan-articles-de-la-facture-libre.md`, § 2.7) : l'acheteur, un article ou
 * une quantité. Une même demande ne part pas deux fois ; une réponse dépassée
 * est ignorée. `pending` interdit d'enregistrer un prix qui va changer.
 */
export class BillablePrices {
  private readonly waiting = signal(false);
  private readonly failure = signal<string | null>(null);
  readonly pending = this.waiting.asReadonly();
  readonly error = this.failure.asReadonly();

  private timer: ReturnType<typeof setTimeout> | null = null;
  private sequence = 0;
  private asked = '';

  private readonly read: (
    buyer: BillableBuyer,
    lines: AskedLines,
  ) => Promise<BillableArticlePricesView>;
  private readonly apply: (answer: BillableArticlePricesView) => void;

  constructor(
    read: (buyer: BillableBuyer, lines: AskedLines) => Promise<BillableArticlePricesView>,
    apply: (answer: BillableArticlePricesView) => void,
  ) {
    this.read = read;
    this.apply = apply;
  }

  /** Un brouillon rouvert garde ses prix : cette saisie-là est tenue pour déjà demandée. */
  adopt(buyer: BillableBuyer | null, entries: readonly DraftEntry[]): void {
    this.asked = keyOf(buyer, askedLinesOf(entries));
  }

  schedule(buyer: BillableBuyer | null, entries: readonly DraftEntry[]): void {
    const lines = askedLinesOf(entries);
    const key = keyOf(buyer, lines);
    if (key === this.asked) {
      return;
    }
    this.asked = key;
    this.failure.set(null);
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const sequence = ++this.sequence;
    if (buyer === null || lines.length === 0) {
      this.waiting.set(false);
      return;
    }
    this.waiting.set(true);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run(buyer, lines, sequence);
    }, PRICES_DELAY_MS);
  }

  private async run(buyer: BillableBuyer, lines: AskedLines, sequence: number): Promise<void> {
    try {
      const answer = await this.read(buyer, lines);
      if (sequence === this.sequence) {
        this.apply(answer);
        this.waiting.set(false);
      }
    } catch (caught) {
      if (sequence === this.sequence) {
        this.failure.set(
          httpErrorMessage(
            caught,
            "Les prix de l'acheteur sont illisibles : les saisir à la main.",
          ),
        );
        this.waiting.set(false);
      }
    }
  }
}

function keyOf(buyer: BillableBuyer | null, lines: AskedLines): string {
  return lines.length === 0 ? '' : JSON.stringify([buyer, lines]);
}
