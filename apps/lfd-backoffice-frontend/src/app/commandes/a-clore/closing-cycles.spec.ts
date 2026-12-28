import { describe, expect, it } from 'vitest';

import { closingCycles, cycleFigures, cycleLabel, invoiceLines } from './closing-cycles';
import { cycleOf, groupOf, orderOf, VALIDATED } from './closing-cycles.testing';

const passed = cycleOf({
  closesAt: '2026-10-31T23:00:00.000Z',
  issuesAt: '2026-10-31T22:55:00.000Z',
  passed: true,
});
const emptyWeek = cycleOf({
  closesAt: '2026-11-22T23:00:00.000Z',
  issuesAt: '2026-11-22T22:55:00.000Z',
  groups: [],
  retainedCount: 0,
});

describe('les cycles à clore', () => {
  it('le prochain cycle est le premier qui a des factures ; les retenues suivent', () => {
    const cycles = closingCycles([cycleOf(), emptyWeek, passed]);
    expect(cycles.map((cycle) => cycle.closesAt)).toEqual([cycleOf().closesAt, passed.closesAt]);
    expect(cycles.map((cycle, index) => cycleLabel(cycle, index === 0))).toEqual([
      'Prochain cycle · 30 novembre',
      'Retenues · 31 octobre (1)',
    ]);
  });

  it('sans aucune facture à venir, la prochaine clôture reste ; une passée dont tout est repris sort', () => {
    const settled = { ...passed, retainedCount: 0, groups: [groupOf({ verdict: 'resumed' })] };
    expect(closingCycles([settled, cycleOf({ groups: [] }), emptyWeek])).toEqual([emptyWeek]);
  });

  it('compte les factures, leur total et les bons à pointer, sans une reprise', () => {
    const figures = cycleFigures(
      cycleOf({
        groups: [
          groupOf({ orders: [orderOf('o1'), orderOf('o2')], totalTtcCents: 2_000 }),
          groupOf({ payerCompanyId: 'co_2', orders: [orderOf('o3', VALIDATED)] }),
          groupOf({ payerCompanyId: 'co_3', verdict: 'resumed', totalTtcCents: null }),
        ],
      }),
    );
    expect(figures).toMatchObject({ invoices: 2, ready: 1, toValidate: 2 });
    expect(figures.total).toMatch(/30,00/);
  });

  it('un montant manquant fait taire le total plutôt que de le fausser', () => {
    const { totalTtcCents: _absent, ...older } = groupOf();
    expect(cycleFigures(cycleOf({ groups: [older, groupOf()] })).total).toBeNull();
  });
});

describe('les factures d’un cycle', () => {
  it('met en tête ce qui bloque, puis ce qui se pointe', () => {
    const lines = invoiceLines(
      cycleOf({
        groups: [
          groupOf({ payerCompanyId: 'ready', orders: [orderOf('o1', VALIDATED)] }),
          groupOf({ payerCompanyId: 'todo' }),
          groupOf({
            payerCompanyId: 'gap',
            orders: [orderOf('o2', { gaps: ['unsettled'] }), orderOf('o3')],
          }),
        ],
      }),
      '',
    );
    expect(lines.map((line) => [line.payerCompanyId, line.state])).toEqual([
      ['gap', 'blocked'],
      ['todo', 'to_validate'],
      ['ready', 'ready'],
    ]);
    expect(lines[0]?.validable.map((order) => order.orderId)).toEqual(['o3']);
    expect(lines[0]?.reasons).toEqual(['ORD-o2 : Retiré, mais pas encore soldé']);
  });

  it('une retenue passée, tout pointé, peut s’émettre et dit sa date limite', () => {
    const [line] = invoiceLines(
      cycleOf({
        passed: true,
        groups: [
          groupOf({
            toPointCount: 0,
            orders: [orderOf('o1', VALIDATED)],
            retainedUntil: '2026-12-31T22:55:00.000Z',
          }),
        ],
      }),
      '',
    );
    expect(line?.issuable).toBe(true);
    expect(line?.reasons.join(' ')).toContain('à émettre avant le 31 décembre, 23h55');
  });

  it('cherche l’enseigne et la raison sociale', () => {
    const cycle = cycleOf({ groups: [groupOf({ payerTradeName: 'Le Port' })] });
    expect(invoiceLines(cycle, 'port')).toHaveLength(1);
    expect(invoiceLines(cycle, 'cafe')).toHaveLength(1);
    expect(invoiceLines(cycle, 'montagne')).toHaveLength(0);
  });
});

describe('une commande facturée à part', () => {
  it('se distingue de la facture habituelle du même client, sous une clé à elle', () => {
    const lines = invoiceLines(
      cycleOf({
        groups: [
          groupOf(),
          groupOf({ separateOrder: { orderId: 'o9', orderNumber: 'CMD-9' } }),
          groupOf({ separateOrder: { orderId: 'o8', orderNumber: 'CMD-8' } }),
        ],
      }),
      '',
    );

    expect(lines.map((line) => line.separate)).toEqual([null, 'À part : CMD-9', 'À part : CMD-8']);
    expect(new Set(lines.map((line) => line.key)).size).toBe(3);
  });
});
