import { describe, expect, it } from 'vitest';

import { effectPhrase, originPhrase } from '../promotion-format';

describe('les mots de l’écran Promotions', () => {
  it("dit l'effet dans son unité", () => {
    expect(effectPhrase({ kind: 'percent_off', value: 2000 })).toBe('−20 %');
    expect(effectPhrase({ kind: 'percent_off', value: 1250 })).toBe('−12,5 %');
    expect(effectPhrase({ kind: 'unit_amount_off', value: 50_000 })).toMatch(/^−0,50\s€ l'unité$/u);
    expect(effectPhrase({ kind: 'basket_amount_off', value: 500 })).toMatch(
      /^−5,00\s€ sur le panier$/u,
    );
  });

  it("dit l'origine d'une reprise", () => {
    expect(originPhrase(null)).toBeNull();
    expect(originPhrase('pickup_discount:pk_coeur:b2b')).toContain('remise de retrait');
    expect(originPhrase('price_rule:r_1')).toContain('Règles de prix');
  });
});
