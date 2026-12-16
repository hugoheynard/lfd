import type { AgentReadView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { answerText, foundText } from './agent-read-text';

const ORDERS: AgentReadView = {
  path: '/admin/orders/:id/lines',
  handler: 'AdminOrdersController.lines',
  description: "Les lignes d'une commande livrée",
  permissions: ['b2b_orders:read'],
  filters: {
    type: 'object',
    required: ['day'],
    properties: {
      day: { type: 'string', format: 'date' },
      status: { type: 'string', enum: ['paid', 'ready'] },
    },
  },
};
const all = { fields: [], items: 50 };

describe('foundText', () => {
  it('trouve par la phrase, sans accent, pluriel ni mot vide, et la montre', () => {
    const text = foundText([ORDERS], 'les lignes des commandes livrees');
    expect(text).toContain('/admin/orders/:id/lines — Les lignes d');
    expect(foundText([ORDERS], 'les factures')).toContain('Aucune lecture');
  });

  it('rend le chemin, ses paramètres, et les filtres avec leurs valeurs', () => {
    const text = foundText([ORDERS], 'Órders lines');

    expect(text).toContain('/admin/orders/:id/lines');
    expect(text).toContain('dans le chemin : id');
    expect(text).toContain('day* : date ; status : paid|ready');
  });

  it('rend la lecture la plus générale d’abord', () => {
    const text = foundText([ORDERS, { ...ORDERS, path: '/admin/orders' }], 'orders');

    expect(text.indexOf('/admin/orders —')).toBeLessThan(text.indexOf('/admin/orders/:id/lines'));
  });

  it('dit qu’il n’a rien trouvé, et comment chercher', () => {
    expect(foundText([ORDERS], 'factures')).toContain('un seul mot');
  });

  it('dit combien de lectures il ne montre pas', () => {
    const many = Array.from({ length: 45 }, (_, index) => ({
      ...ORDERS,
      path: `/orders/${index}`,
    }));

    expect(foundText(many, 'orders')).toContain('5 NON MONTRÉE(S)');
  });
});

describe('answerText', () => {
  it('garde les champs demandés, à travers les listes', () => {
    const answer = { items: [{ id: 'a', total: { cents: 5, tax: 1 } }], page: 1 };

    expect(
      JSON.parse(answerText(answer, { fields: ['items.id', 'items.total.cents'], items: 50 })),
    ).toEqual({ items: [{ id: 'a', total: { cents: 5 } }] });
  });

  it('signale un champ demandé qui n’existe pas, au lieu de le taire', () => {
    expect(answerText({ id: 'a' }, { fields: ['reference'], items: 50 })).toContain('champ absent');
  });

  it('annonce une liste coupée, avec le compte', () => {
    const text = answerText({ orders: [1, 2, 3] }, { fields: [], items: 2 });

    expect(text).toContain('LISTES COUPÉES — orders : 2 sur 3');
  });

  it('masque les jetons et les IBAN entiers', () => {
    const text = answerText(
      { handoverToken: 'abc123', note: 'IBAN FR76 3000 6000 0112 3456 7890 189', last4: '0189' },
      all,
    );

    expect(text).not.toContain('abc123');
    expect(text).not.toContain('3000 6000');
    expect(text).toContain('0189');
  });

  it('ne masque pas un jeton absent, ni un numéro de TVA', () => {
    const text = answerText({ handoverToken: null, vat: 'FR12345678901' }, all);

    expect(text).toContain('"handoverToken": null');
    expect(text).toContain('FR12345678901');
  });

  it('rend la forme quand la réponse est trop longue', () => {
    const text = answerText({ rows: [{ name: 'x'.repeat(50_000) }] }, all);

    expect(text.length).toBeLessThan(1_000);
    expect(text).toContain('rows[].name : string');
  });
});
