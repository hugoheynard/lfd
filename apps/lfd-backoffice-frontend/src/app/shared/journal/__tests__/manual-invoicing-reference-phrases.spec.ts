import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** **Les phrases du référentiel de la facture libre** : activités, articles, réglages. */

function fact(type: string, subjectType: string, payload: Record<string, unknown>): FactInput {
  return {
    type,
    payload,
    subjectType,
    subjectId: 'id_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

const ARTICLE = {
  subjectLabel: 'COFFRET — Coffret',
  label: 'Coffret',
  unitCode: 'H87',
  defaultUnitPriceMillicents: 2_000_000,
  vatRatePercent: 5.5,
  activity: { id: 'btob-sales-pf', name: 'BTOB - ventes PF' },
};

describe('le référentiel de la facture libre', () => {
  it('dit l’ouverture d’une activité et la version d’un compte', () => {
    expect(
      renderFact(
        fact('accounting_activity.opened', 'accounting_activity', { subjectLabel: 'Événements' }),
      ).sentence,
    ).toBe('Colette Martin a ouvert l’activité « Événements »');
    expect(
      renderFact(
        fact('accounting_activity.account_added', 'accounting_activity', {
          subjectLabel: 'Événements',
          ratePercent: 20,
          account: '706100',
          effectiveFrom: '2027-01-01',
        }),
      ).sentence,
    ).toMatch(
      /a ajouté à l’activité « Événements » le compte 706100 au taux de 20.*%, à partir du/u,
    );
  });

  it('dit la création d’un article avec ce qu’il pré-remplit, puis son archivage', () => {
    const created = renderFact(
      fact('manual_invoice_article.created', 'manual_invoice_article', ARTICLE),
    );
    expect(created.sentence).toMatch(
      /^Colette Martin a créé l’article « COFFRET — Coffret » \(pièce, /u,
    );
    expect(created.sentence).toContain('BTOB - ventes PF');
    expect(
      renderFact(
        fact('manual_invoice_article.archived', 'manual_invoice_article', {
          subjectLabel: 'COFFRET — Coffret',
        }),
      ).sentence,
    ).toBe('Colette Martin a archivé l’article « COFFRET — Coffret »');
  });

  it('dit les réglages d’une société, code « clients divers » absent compris', () => {
    const sentence = renderFact(
      fact('legal_entity.manual_invoice_settings_changed', 'legal_entity', {
        subjectLabel: 'La Folie Douce SAS',
        paymentDueDays: 30,
        defaultPaymentChoice: 'transfer',
        quoteValidityDays: 15,
        sundryCustomersLedgerCode: null,
      }),
    ).sentence;
    expect(sentence).toMatch(
      /^Colette Martin a réglé la facture libre de l’entité émettrice « La Folie Douce SAS » : échéance à 30/u,
    );
    expect(sentence).toContain('virement par défaut');
    expect(sentence).toContain('clients divers non réglé');
  });

  it('dit si le prélèvement des factures libres est ouvert', () => {
    const { sentence } = renderFact(
      fact('legal_entity.manual_invoice_settings_changed', 'legal_entity', {
        subjectLabel: 'La Folie Douce SAS',
        paymentDueDays: 30,
        defaultPaymentChoice: 'transfer',
        quoteValidityDays: 15,
        sundryCustomersLedgerCode: null,
        directDebitOpen: true,
      }),
    );
    expect(sentence).toContain('prélèvement des factures libres ouvert');
  });
});
