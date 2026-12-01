import type { AtelierSheet, ClientSheet, StaffSheet } from '@lfd/contracts';

import { orderSheetFileName, renderOrderSheetText } from '../order-sheet-text';

/**
 * Le cas qui ouvre ce fichier est une **régression** : `renderDeliveryNote`
 * imprimait `BON DE LIVRAISON` en tête d'un document dont la ligne suivante
 * pouvait dire « Retrait au laboratoire ». Un bon de livraison pour une commande
 * que personne ne livre (corrigé le 2026-09-07).
 */

const COMMON = {
  orderId: 'order_1',
  reference: 'CMD-4812',
  placedAt: '2026-09-07T06:00:00.000Z',
  requestedFor: '2026-09-08',
  fulfillment: {
    method: 'pickup' as const,
    address: {
      ligne1: 'route de la Balme',
      ligne2: '',
      codePostal: '73150',
      ville: "Val d'Isère",
    },
    window: null,
    contact: null,
    signatureRequired: false,
  },
  note: '',
  issuedAt: '2026-09-07T06:00:00.000Z',
  revision: 0,
  externalOrderNumber: null,
};

const MONEY = {
  subtotalCents: 1000,
  discountCents: 100,
  voucherDiscountCents: 0,
  discountAdjustment: null,
  deliveryFeeCents: 0,
  lateFeeCents: 0,
  vatCents: 50,
  pretaxCents: 900,
  totalCents: 950,
  currency: 'EUR',
  settlement: 'paid' as const,
};

function atelier(overrides: Partial<AtelierSheet> = {}): AtelierSheet {
  return {
    ...COMMON,
    audience: 'atelier',
    lines: [{ sku: 'PAIN-TRAD', productName: 'Tradition', quantity: 12 }],
    ...overrides,
  };
}

function client(overrides: Partial<ClientSheet> = {}): ClientSheet {
  return {
    ...COMMON,
    audience: 'client',
    lines: [
      {
        productName: 'Tradition',
        quantity: 12,
        unitPriceMillicents: 120_000,
        vatRate: 0.055,
        lineTotalCents: 1000,
        priceLabels: [],
      },
    ],
    money: MONEY,
    ...overrides,
  };
}

function staff(): StaffSheet {
  return {
    ...COMMON,
    audience: 'staff',
    lines: [
      {
        sku: 'PAIN-TRAD',
        productName: 'Tradition',
        quantity: 12,
        unitPriceMillicents: 120_000,
        vatRate: 0.055,
        lineTotalCents: 1000,
        priceLabels: [],
        entryPriceMillicents: 150_000,
        floored: false,
      },
    ],
    money: MONEY,
  };
}

describe("l'en-tête — la référence de commande du client", () => {
  it('le client la lit dans ses mots, sous notre numéro', () => {
    const text = renderOrderSheetText(client({ externalOrderNumber: 'PO-2026-0778' }));
    const lines = text.split('\n');
    const ours = lines.findIndex((line) => line.startsWith('Commande      : CMD-4812'));

    expect(lines[ours + 1]).toBe('Votre référence de commande : PO-2026-0778');
  });

  it("l'équipe et le fournil la lisent dans les mots de l'équipe", () => {
    const team = 'Réf. de commande donnée par le client : PO-2026-0778';

    expect(renderOrderSheetText({ ...staff(), externalOrderNumber: 'PO-2026-0778' })).toContain(
      team,
    );
    expect(renderOrderSheetText(atelier({ externalOrderNumber: 'PO-2026-0778' }))).toContain(team);
  });

  it("sans référence, l'en-tête d'avant, à la lettre", () => {
    const text = renderOrderSheetText(client());

    expect(text).not.toContain('référence de commande');
    expect(text).not.toContain('Réf. de commande');
  });
});

describe("l'en-tête", () => {
  it('annonce une CONFIRMATION DE COMMANDE, jamais une livraison — y compris sur un RETRAIT', () => {
    // Régression : l'en-tête était en dur `BON DE LIVRAISON`, sous une ligne
    // « Acheminement : Retrait au laboratoire ». Le document tirait son nom d'un
    // de ses champs.
    const text = renderOrderSheetText(atelier());

    expect(text.startsWith('CONFIRMATION DE COMMANDE')).toBe(true);
    expect(text).not.toContain('BON DE LIVRAISON');
    expect(text).toContain('Acheminement  : Retrait');
    expect(text).not.toContain('laboratoire');
  });

  /** Régression : la version texte disait « Retrait au laboratoire » quel que soit le point. */
  it('nomme le point de retrait choisi', () => {
    const base = atelier();
    const text = renderOrderSheetText({
      ...base,
      fulfillment: { ...base.fulfillment, pickupLabel: 'La Folie Bakery' },
    });

    expect(text).toContain('Acheminement  : Retrait · La Folie Bakery');
  });

  it("nomme la livraison quand c'en est une, sans changer de titre", () => {
    const text = renderOrderSheetText(
      atelier({
        fulfillment: {
          ...COMMON.fulfillment,
          method: 'delivery',
          address: {
            ligne1: '12 rue du Coin Ferrand',
            ligne2: '',
            codePostal: '73150',
            ville: 'Tignes',
          },
        },
      }),
    );

    expect(text.startsWith('CONFIRMATION DE COMMANDE')).toBe(true);
    expect(text).toContain('Acheminement  : Livraison par coursier');
    expect(text).toContain('Tignes');
  });

  it("tait la date souhaitée quand la commande n'en porte pas", () => {
    expect(renderOrderSheetText(atelier({ requestedFor: null }))).not.toContain('Souhaitée le');
  });
});

describe("la feuille de l'atelier", () => {
  it("ne contient AUCUN montant — il n'y en a pas à imprimer", () => {
    const text = renderOrderSheetText(atelier());

    expect(text).not.toMatch(/€|\bHT\b|\bTTC\b|DÉCOMPTE/u);
  });

  it('ouvre chaque ligne par sa quantité et la ferme par son SKU', () => {
    expect(renderOrderSheetText(atelier())).toContain('   12 × Tradition (PAIN-TRAD)');
  });

  it("ne porte pas la mention « ce n'est pas une facture » — rien ne prête à confusion", () => {
    expect(renderOrderSheetText(atelier())).not.toContain("Ce n'est pas une facture");
  });
});

describe('la feuille chiffrée', () => {
  it("porte le décompte, dans l'ordre où les termes se sont appliqués", () => {
    const text = renderOrderSheetText(client());

    expect(text).toContain('DÉCOMPTE');
    expect(text).toContain('Sous-total HT');
    expect(text).toContain('Remise');
    expect(text).toContain('Total TTC');
  });

  it("DIT qu'elle n'est pas une facture", () => {
    // Le seul écart entre les deux pièces est un numéro de série que la
    // plateforme n'a pas : un document chiffré muet là-dessus sera classé comme
    // une facture par le premier comptable qui le reçoit.
    expect(renderOrderSheetText(client())).toContain("Ce n'est pas une facture.");
  });

  it("tait les termes à zéro plutôt que d'imprimer des lignes vides", () => {
    const text = renderOrderSheetText(client());

    expect(text).not.toContain('Coursier');
    expect(text).not.toContain('Surtaxe');
  });

  it('imprime le bon de fidélité sur sa propre ligne, après la remise', () => {
    // Plan des points, C7 : la facture et l'assiette des points les distinguent.
    const text = renderOrderSheetText(client({ money: { ...MONEY, voucherDiscountCents: 500 } }));

    expect(text).toContain('Bon fidélité');
    expect(text.indexOf('Remise')).toBeLessThan(text.indexOf('Bon fidélité'));
  });

  it("tait le bon quand il n'y en a pas", () => {
    expect(renderOrderSheetText(client())).not.toContain('Bon fidélité');
  });

  it("n'imprime pas de SKU sur la feuille du client, et en imprime sur celle du staff", () => {
    expect(renderOrderSheetText(client())).not.toContain('PAIN-TRAD');
    expect(renderOrderSheetText(staff())).toContain('PAIN-TRAD');
  });
});

describe('le pied', () => {
  it('date le bon de la RÉVISION, et la nomme', () => {
    // Sans ces deux mentions, deux versions du même bon circulent après un
    // avenant sans qu'on puisse les distinguer.
    const text = renderOrderSheetText(atelier());

    expect(text).toMatch(/Arrêté le .+ · révision 0/u);
  });

  it("dit « Arrêté », jamais « Tiré » — l'instant est celui de la révision", () => {
    const text = renderOrderSheetText(atelier());

    expect(text).not.toContain('Tiré le');
  });
});

describe('la note', () => {
  it('la rend quand il y en a une', () => {
    expect(renderOrderSheetText(atelier({ note: 'Sonner au 2e' }))).toContain(
      'Note : Sonner au 2e',
    );
  });

  it("ne laisse pas une étiquette vide quand il n'y en a pas", () => {
    expect(renderOrderSheetText(atelier())).not.toContain('Note :');
  });
});

describe('le nom de fichier', () => {
  it("porte l'audience : deux exemplaires ne se confondent pas sur un bureau", () => {
    expect(orderSheetFileName(atelier())).toBe('confirmation-de-commande-CMD-4812-atelier.txt');
    expect(orderSheetFileName(client())).toBe('confirmation-de-commande-CMD-4812-client.txt');
  });
});

/**
 * F5 (plan `bons-et-facture-concordants`) : la TVA d'un pro au compte se
 * calcule une fois sur la facture du mois. Son bon ne chiffre que le HT.
 */
describe('le bon d’un pro au compte (F5)', () => {
  const withSettlement = (settlement: 'paid' | 'due' | 'account' | 'free'): string =>
    renderOrderSheetText(client({ money: { ...MONEY, settlement } }));

  it('au compte : le total HT et la mention, AUCUN chiffre de TVA ni de TTC', () => {
    const text = withSettlement('account');

    // 10,00 € d'articles − 1,00 € de remise = 9,00 € HT.
    expect(text).toContain('Total HT');
    expect(text).toContain('9,00');
    expect(text).toContain('TVA et TTC sur la facture du mois.');
    expect(text).not.toContain('Total TTC');
    expect(text).not.toContain('9,50');
    expect(text).not.toContain('0,50');
  });

  /**
   * Régression : le bon texte lisait « total − TVA », puis refaisait la règle
   * du bon. Il lit le HT posé par le serveur (plan L6) — montants
   * volontairement incohérents avec lui (2026-11-04).
   */
  it('au compte : le HT de la feuille, tel quel', () => {
    const text = renderOrderSheetText(
      client({
        money: {
          ...MONEY,
          settlement: 'account',
          vatCents: 0,
          totalCents: 4_321,
          pretaxCents: 1_234,
        },
      }),
    );

    expect(text).toContain('12,34');
    expect(text).not.toContain('9,00');
    expect(text).not.toContain('43,21');
  });

  it.each(['paid', 'due', 'free'] as const)('%s : TVA et total TTC inchangés', (settlement) => {
    const text = withSettlement(settlement);

    expect(text).toContain('Total TTC');
    expect(text).toContain('9,50');
    expect(text).not.toContain('facture du mois');
  });
});

describe('plusieurs remises de panier (plan des promotions, M6)', () => {
  it('une seule remise : la ligne « Remise » d’hier, alignée au caractère près', () => {
    const line = renderOrderSheetText(client())
      .split('\n')
      .find((text) => text.startsWith('  Remise'));
    expect(line).toBe(`  Remise        ${'−1,00 €'.padStart(26, ' ')}`.replace(' €', ' €'));
  });

  it('deux remises : une ligne chacune, nommée par son libellé figé', () => {
    const text = renderOrderSheetText(
      client({
        money: {
          ...MONEY,
          discountLines: [
            { label: 'Été', cents: 70, ttcCents: null },
            { label: 'Remise', cents: 30, ttcCents: null },
          ],
        },
      }),
    );
    const labels = ['  Été ', '  Remise '];
    const lines = text.split('\n').filter((line) => labels.some((label) => line.startsWith(label)));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Été');
    expect(lines.every((line) => line.length === lines[0]?.length)).toBe(true);
  });
});
