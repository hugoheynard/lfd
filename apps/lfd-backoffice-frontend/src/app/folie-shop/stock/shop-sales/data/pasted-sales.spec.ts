import { describe, expect, it } from 'vitest';

import { readPastedSales } from './pasted-sales';

describe('readPastedSales', () => {
  it('lit un tableur et un CSV, et additionne une référence répétée', () => {
    const { lines, unreadable } = readPastedSales(
      'FS-A\t2\r\nfs-b ; 1 250\n\n"FS-A";"3,00"\nFS-C;1;;',
    );
    expect(lines).toEqual([
      { sku: 'FS-A', quantity: 5 },
      { sku: 'FS-B', quantity: 1250 },
      { sku: 'FS-C', quantity: 1 },
    ]);
    expect(unreadable).toEqual([]);
  });

  it('montre chaque ligne illisible avec son rang et sa raison, sans rien deviner', () => {
    const { lines, unreadable } = readPastedSales(
      [
        'Référence;Quantité',
        'FS-A;1',
        'FS-B',
        'ABC-12;2',
        'FS-C;1,5',
        'FS-D;-1',
        'FS-E;0',
        'FS-F;1;12,00',
      ].join('\n'),
    );
    expect(lines).toEqual([{ sku: 'FS-A', quantity: 1 }]);
    expect(unreadable.map(({ row }) => row)).toEqual([1, 3, 4, 5, 6, 7, 8]);
    expect(unreadable[1]?.why).toContain('manque la quantité');
    expect(unreadable[2]?.why).toContain('FS-');
    expect(unreadable[3]?.why).toContain('nombre entier');
    expect(unreadable[6]?.why).toContain('Trop de colonnes');
  });

  it('un code-barres se cherche, puis vaut sa référence, ou se dit inconnu', () => {
    const text = '3760123456789;2\nFS-A;1\n3760123456796;1';
    expect(readPastedSales(text)).toMatchObject({
      lines: [{ sku: 'FS-A', quantity: 1 }],
      unreadable: [],
      toSearch: ['3760123456789', '3760123456796'],
    });
    const read = readPastedSales(
      text,
      new Map([
        ['3760123456789', 'FS-A'],
        ['3760123456796', null],
      ]),
    );
    expect(read.lines).toEqual([{ sku: 'FS-A', quantity: 3 }]);
    expect(read.toSearch).toEqual([]);
    expect(read.unreadable[0]?.why).toContain('Aucun article');
  });
});
