import { describe, expect, it } from 'vitest';

import { outsideSettlementGapOf } from '../outside-settlement-gap';

const text = (s: string | null): string => (s ?? '').replace(/\s/gu, ' ');

describe('outsideSettlementGapOf — l’écart d’une commande prépayée hors système', () => {
  it('prépayée en boutique : l’écart se règle à la caisse, en plus', () => {
    expect(text(outsideSettlementGapOf('shop_till_prepaid', 320))).toContain(
      'Écart de 3,20 € à régler à la caisse de la boutique : le client paie 3,20 € de plus.',
    );
  });

  it('application tierce : l’écart se règle dans l’application, en moins', () => {
    expect(text(outsideSettlementGapOf('third_party_app', -150))).toContain(
      'Écart de 1,50 € à régler dans l’application ou sur la facture externe : 1,50 € à rendre au client.',
    );
  });

  it('facturée hors de l’application : l’écart va sur la facture de l’organisateur', () => {
    const said = text(outsideSettlementGapOf('billed_outside', 320));

    expect(said).toContain('l’écart de 3,20 € en plus est à reporter sur la facture');
    expect(said).not.toMatch(/régler|paie|rendre/u);
    expect(outsideSettlementGapOf('billed_outside', 0)).toBeNull();
  });

  it('ne dit rien sans écart, ni pour un régime réglé au retrait ou chez nous', () => {
    expect(outsideSettlementGapOf('third_party_app', 0)).toBeNull();
    expect(outsideSettlementGapOf('shop_till', 320)).toBeNull();
    expect(outsideSettlementGapOf('paid', 320)).toBeNull();
  });
});
