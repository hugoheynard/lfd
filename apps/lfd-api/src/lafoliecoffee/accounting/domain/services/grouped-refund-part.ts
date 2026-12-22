import type { InvoiceVatBreakdown, InvoiceVatCategory } from "@lfd/money";

/**
 * **La part d'une commande dans sa facture regroupée, encore à créditer**
 * (`plan-facture-carte-regroupee.md`, § 8.2). Pur : la ventilation de la
 * commande et celles de ses avoirs sont données.
 *
 * La part d'une commande est sa ventilation prise SEULE — ses lignes, à ses
 * taux, avec la TVA que sa carte a payée —, et non une quote-part de la TVA
 * de la facture : un remboursement rend de l'argent payé, et le total d'une
 * commande remboursée en entier est ce qu'elle a payé, au centime. Ses avoirs
 * (ceux qui citent la commande, `refund_credit`) en sont retirés taux par
 * taux. L'arrondi de la facture (BT-114) n'y entre donc pas : il reste sur la
 * facture, jamais dans un avoir.
 *
 * Conséquence, assumée : quand l'arrondi est POSITIF (les cartes ont payé un
 * peu plus que le TTC), rembourser toutes les commandes en entier ferait
 * dépasser la facture de cet arrondi sur la dernière — l'émission le refuse
 * (`credit_exceeds_remaining`) et le remboursement est signalé, jamais
 * tronqué. Négatif, il laisse sur la facture un reste égal à l'arrondi, dont
 * le reste dû est nul.
 */
export function orderCreditablePart(
  order: InvoiceVatBreakdown,
  orderCreditNotes: readonly InvoiceVatBreakdown[],
): InvoiceVatBreakdown {
  const categories = order.categories.flatMap((category): InvoiceVatCategory[] => {
    const credited = orderCreditNotes.flatMap((note) =>
      note.categories.filter((c) => c.rate === category.rate),
    );
    const base = category.taxableBaseCents - sum(credited.map((c) => c.taxableBaseCents));
    const vat = category.vatCents - sum(credited.map((c) => c.vatCents));
    return base + vat > 0
      ? [
          {
            rate: category.rate,
            goodsHtCents: base,
            allowances: [],
            charges: [],
            taxableBaseCents: base,
            vatCents: vat,
          },
        ]
      : [];
  });
  const base = sum(categories.map((c) => c.taxableBaseCents));
  const vat = sum(categories.map((c) => c.vatCents));
  return {
    categories,
    goodsHtCents: base,
    allowancesCents: 0,
    chargesCents: 0,
    taxableBaseCents: base,
    vatCents: vat,
    totalCents: base + vat,
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
