import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** Les ventes aux particuliers : ce que le système enregistre, et la date qu'une personne pose. */

function sentence(input: FactInput): string {
  return renderFact(input).sentence.replace(/\s/gu, ' ');
}

function saleFact(type: string, payload: Record<string, unknown>): FactInput {
  return {
    type,
    payload: { subjectLabel: 'ORD-142', ...payload },
    subjectType: 'order',
    subjectId: 'ord_1',
    actorName: null,
    actorType: 'system',
  };
}

function startFact(startsOn: string | null): FactInput {
  return {
    type: 'legal_entity.retail_sales_start_set',
    payload: { subjectLabel: 'CRZ', startsOn },
    subjectType: 'legal_entity',
    subjectId: 'le_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

describe('les ventes aux particuliers', () => {
  it('dit la vente enregistrée, son montant et son jour', () => {
    expect(
      sentence(
        saleFact('order.retail_sale_recorded', { ttcCents: 2_100, settledOn: '2026-12-22' }),
      ),
    ).toMatch(
      /^La vente de la commande ORD-142 a été enregistrée en comptabilité : 21,00 € TTC, livrée le .*2026/u,
    );
  });

  it('dit la vente passée, et qui l’a enregistrée à la main', () => {
    expect(
      sentence({
        ...saleFact('order.retail_sale_recorded_by_hand', {
          ttcCents: 2_100,
          settledOn: '2026-10-05',
        }),
        actorName: 'Colette Martin',
        actorType: 'staff',
      }),
    ).toMatch(
      /^Colette Martin a enregistré à la main la vente passée de la commande ORD-142 : 21,00 € TTC, livrée le .*2026/u,
    );
  });

  it('dit un remboursement retiré, puis rendu', () => {
    expect(sentence(saleFact('order.retail_sale_refunded', { amountCents: 500 }))).toBe(
      'Un remboursement de 5,00 € a été retiré de la vente de la commande ORD-142',
    );
    expect(sentence(saleFact('order.retail_sale_refund_cancelled', { amountCents: 500 }))).toBe(
      'Un remboursement de 5,00 € a échoué après coup : il est rendu à la vente de la commande ORD-142',
    );
  });

  it('dit la vente à reprendre et sa raison', () => {
    expect(sentence(saleFact('order.retail_sale_unrecorded', { message: 'TVA à revoir.' }))).toBe(
      'La vente de la commande ORD-142 reste à reprendre en comptabilité : TVA à revoir.',
    );
  });

  it('dit la facture établie, son numéro et qui l’a établie', () => {
    expect(
      sentence({
        ...saleFact('order.retail_invoice_issued', {
          invoice: { id: 'inv_1', name: 'FA-LFC-2026-000012' },
          totalCents: 2_100,
        }),
        actorName: 'Colette Martin',
        actorType: 'staff',
      }),
    ).toBe(
      'Colette Martin a établi, à la demande du client, la facture « FA-LFC-2026-000012 » de la commande ORD-142 : 21,00 € TTC',
    );
  });

  it('dit la date de départ posée, puis retirée', () => {
    expect(sentence(startFact('2026-12-22'))).toMatch(
      /^Colette Martin a fixé la date de départ des ventes aux particuliers de « CRZ » au .*2026/u,
    );
    expect(sentence(startFact(null))).toBe(
      'Colette Martin a retiré la date de départ des ventes aux particuliers de « CRZ »',
    );
  });
});
