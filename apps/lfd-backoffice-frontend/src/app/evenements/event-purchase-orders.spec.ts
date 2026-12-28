import type { EventLineView, EventPurchaseOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  canBeIssued,
  changeSentence,
  hasLivePurchaseOrder,
  issuableTogether,
  issueBlocker,
  purchaseOrderFileName,
  purchaseOrderRows,
  purchaseOrdersLabel,
  stateLabel,
  unassignedSentence,
  type PurchaseOrderRow,
} from './event-purchase-orders';

const CHANGE = { kind: 'changed', label: 'Mini pizzas', from: '4', to: '80' } as const;

function line(supplierId: string | null, change: Partial<EventLineView> = {}): EventLineView {
  return {
    id: 'l',
    section: null,
    label: 'Mini pizzas',
    sku: null,
    saleUnit: null,
    quantity: 4,
    unit: 'pièce',
    note: null,
    incomplete: false,
    supplierId,
    supplierName: supplierId,
    ...change,
  };
}

function bon(change: Partial<EventPurchaseOrderView> = {}): EventPurchaseOrderView {
  return {
    id: 'b1',
    number: 'BC-2026-0001',
    version: 1,
    supplierId: 'LFC',
    supplierName: 'LFC',
    status: 'issued',
    lineCount: 1,
    issuedAt: '2026-12-28T13:05:00.000Z',
    changes: [],
    pendingChanges: [],
    ...change,
  };
}

function only(
  lines: readonly EventLineView[],
  purchaseOrders: readonly EventPurchaseOrderView[] = [],
): PurchaseOrderRow {
  const [row, ...others] = purchaseOrderRows({ lines, purchaseOrders });
  if (row === undefined || others.length > 0) throw new Error('une rangée attendue');
  return row;
}

describe('les bons d’une commande', () => {
  it('une rangée par fournisseur qui a des lignes ou un bon, jamais pour « sans fournisseur »', () => {
    const rows = purchaseOrderRows({
      lines: [line('LFC'), line(null), line('Cuisine'), line('LFC')],
      purchaseOrders: [bon({ supplierId: 'Traiteur', supplierName: 'Traiteur' })],
    });
    expect(rows.map(({ supplierName, lineCount }) => [supplierName, lineCount])).toEqual([
      ['LFC', 2],
      ['Cuisine', 1],
      ['Traiteur', 0],
    ]);
  });

  it('dit où en est chaque bon', () => {
    const lines = [line('LFC')];
    expect(stateLabel(only(lines))).toBe('Pas encore émis');
    expect(stateLabel(only(lines, [bon()]))).toMatch(/^Émis v1 le 28\/12\/2026/u);
    expect(stateLabel(only(lines, [bon({ pendingChanges: [CHANGE] })]))).toBe('À réémettre');
    expect(stateLabel(only(lines, [bon({ status: 'cancelled' })]))).toBe('Annulé');
  });

  it('un bon à jour ne se réémet pas ; un bon annulé, si, sous la version suivante', () => {
    expect(canBeIssued(only([line('LFC')], [bon()]))).toBe(false);
    const cancelled = only([line('LFC')], [bon({ version: 2, status: 'cancelled' })]);
    expect(canBeIssued(cancelled)).toBe(true);
    expect(cancelled.nextVersion).toBe(3);
    expect(canBeIssued(only([], [bon({ status: 'cancelled' })]))).toBe(false);
  });

  it('nomme ce qui retient : les lignes à compléter, ou plus aucun produit', () => {
    const lines = [line(null), line('LFC', { incomplete: true }), line('LFC')];
    expect(issueBlocker(only(lines))).toBe('À compléter avant d’émettre : ligne 2 (Mini pizzas).');
    expect(issueBlocker(only([], [bon({ pendingChanges: [CHANGE] })]))).toContain('annulez ce bon');
    expect(issueBlocker(only([line('LFC')]))).toBeNull();
  });

  it('« tous les bons » : plusieurs à émettre, aucun retenu, et pas un bon annulé', () => {
    const two = [line('LFC'), line('Cuisine')];
    const together = (lines: readonly EventLineView[]) =>
      issuableTogether(purchaseOrderRows({ lines, purchaseOrders: [] })).length;
    expect(together(two)).toBe(2);
    expect(together([line('LFC')])).toBe(0);
    expect(together([line('LFC'), line('Cuisine', { incomplete: true })])).toBe(0);
    const cancelled = [bon({ status: 'cancelled' })];
    expect(issuableTogether(purchaseOrderRows({ lines: two, purchaseOrders: cancelled }))).toEqual(
      [],
    );
  });

  it('écrit les écarts, un côté absent compris', () => {
    expect(changeSentence(CHANGE)).toBe('Modifié : Mini pizzas, 4 → 80');
    expect(changeSentence({ ...CHANGE, from: null })).toBe('Modifié : Mini pizzas, vide → 80');
    expect(changeSentence({ ...CHANGE, kind: 'added', from: null })).toBe(
      'Ajouté : Mini pizzas, 80',
    );
    expect(changeSentence({ ...CHANGE, kind: 'removed', from: null, to: null })).toBe(
      'Retiré : Mini pizzas',
    );
  });

  it('signale les lignes sans fournisseur', () => {
    expect(unassignedSentence([line('LFC')])).toBe('');
    expect(unassignedSentence([line('LFC'), line(null)])).toContain('Ligne 2 sans fournisseur');
    expect(unassignedSentence([line(null), line(null)])).toContain('Lignes 1, 2 sans');
  });

  it('le repère d’une commande ne compte que les bons en vigueur', () => {
    const label = (...purchaseOrders: EventPurchaseOrderView[]) =>
      purchaseOrdersLabel({ purchaseOrders });
    const late = bon({ pendingChanges: [CHANGE] });
    expect(label()).toBe('Aucun');
    expect(label(bon({ status: 'cancelled' }))).toBe('Aucun');
    expect(label(bon(), bon())).toBe('2 bons émis');
    expect(label(late)).toBe('1 à réémettre');
    expect(label(bon(), late, bon({ status: 'replaced' }))).toBe('2 bons émis, dont 1 à réémettre');
    expect(hasLivePurchaseOrder({ purchaseOrders: [bon({ status: 'replaced' })] })).toBe(false);
  });

  it('nomme le fichier par le numéro et la version', () => {
    expect(purchaseOrderFileName(bon({ version: 2 }))).toBe('BC-2026-0001-v2.pdf');
  });
});
