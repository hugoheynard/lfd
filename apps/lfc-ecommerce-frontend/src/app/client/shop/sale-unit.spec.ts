import {
  firstQuantityOf,
  lineTotalOf,
  nextQuantity,
  pieceMinimumOf,
  pieceMultipleOf,
  previousQuantity,
  quantityLabel,
  requestedLine,
  stepOf,
  typedQuantity,
  type SaleTerms,
} from './sale-unit';

/** P4 de `vente-au-poids.md` : la boutique compte en grammes, au pas de l'article. */
describe('sale-unit', () => {
  const piece: SaleTerms = {};
  const byWeight = (step: number | null, min: number | null): SaleTerms => ({
    saleUnit: 'weight',
    weightStepGrams: step,
    weightMinGrams: min,
  });

  it('une pièce avance d’une pièce, à partir d’une', () => {
    expect(stepOf(piece)).toBe(1);
    expect(firstQuantityOf(piece)).toBe(1);
    expect(nextQuantity(piece, 0)).toBe(1);
    expect(nextQuantity(piece, 3)).toBe(4);
    expect(previousQuantity(piece, 1)).toBe(0);
  });

  // Plan quantité minimale, Q4 : « on ne doit pas pouvoir faire − » sous le minimum.
  it('une pièce à minimum part du minimum, et le « − » au minimum retire la ligne', () => {
    const item: SaleTerms = { minQuantity: 6 };
    expect(pieceMinimumOf(item)).toBe(6);
    expect(firstQuantityOf(item)).toBe(6);
    expect(nextQuantity(item, 0)).toBe(6);
    expect(nextQuantity(item, 6)).toBe(7);
    expect(previousQuantity(item, 7)).toBe(6);
    expect(previousQuantity(item, 6)).toBe(0);
  });

  it('un minimum absent, nul ou d’une pièce ne change rien', () => {
    for (const item of [{}, { minQuantity: null }, { minQuantity: 1 }] satisfies SaleTerms[]) {
      expect(pieceMinimumOf(item)).toBeNull();
      expect(firstQuantityOf(item)).toBe(1);
    }
  });

  it('un article au poids ignore le minimum de pièces', () => {
    const item: SaleTerms = { ...byWeight(100, null), minQuantity: 6 };
    expect(pieceMinimumOf(item)).toBeNull();
    expect(firstQuantityOf(item)).toBe(100);
  });

  it('au poids sans minimum, part du pas et avance du pas', () => {
    const item = byWeight(100, null);
    expect(firstQuantityOf(item)).toBe(100);
    expect(nextQuantity(item, 0)).toBe(100);
    expect(nextQuantity(item, 100)).toBe(200);
  });

  it('au poids avec minimum, part du minimum et le retire en dessous', () => {
    const item = byWeight(50, 200);
    expect(nextQuantity(item, 0)).toBe(200);
    expect(nextQuantity(item, 200)).toBe(250);
    expect(previousQuantity(item, 250)).toBe(200);
    expect(previousQuantity(item, 200)).toBe(0);
  });

  it('un minimum hors du pas part du premier multiple qui l’atteint', () => {
    expect(firstQuantityOf(byWeight(100, 250))).toBe(300);
  });

  it('un article au poids sans pas ne s’ajoute pas', () => {
    const item = byWeight(null, null);
    expect(firstQuantityOf(item)).toBeNull();
    expect(nextQuantity(item, 0)).toBe(0);
  });

  it('dit la quantité : un nombre, ou des grammes puis des kilos', () => {
    expect(quantityLabel(3, 'piece')).toBe('3');
    expect(quantityLabel(500, 'weight')).toBe('500 g');
    expect(quantityLabel(1250, 'weight')).toBe('1,25 kg');
  });

  it('calcule le total au kilo : 12,40 € / kg × 500 g = 6,20 €', () => {
    expect(lineTotalOf(1_240_000, 500, 'weight')).toBe(620);
    expect(lineTotalOf(140_000, 3, 'piece')).toBe(420);
  });

  it('envoie l’unité d’une ligne au poids, et rien de plus pour une pièce', () => {
    expect(requestedLine('SAU-001', 500, byWeight(50, null))).toEqual({
      sku: 'SAU-001',
      quantity: 500,
      saleUnit: 'weight',
    });
    expect(requestedLine('VIE-001', 2, piece)).toEqual({ sku: 'VIE-001', quantity: 2 });
  });

  /** `plan-multiple-de-commande.md`, X4 : « par 12 », le pas d'une pièce. */
  describe('le multiple de commande', () => {
    it('avance de 12 en 12, à partir de 12', () => {
      const item: SaleTerms = { orderMultiple: 12 };
      expect(pieceMultipleOf(item)).toBe(12);
      expect(stepOf(item)).toBe(12);
      expect(firstQuantityOf(item)).toBe(12);
      expect(nextQuantity(item, 12)).toBe(24);
      expect(previousQuantity(item, 12)).toBe(0);
      expect(typedQuantity(item, 15)).toBe(24);
    });

    it('part du plus petit multiple qui atteint le minimum', () => {
      expect(firstQuantityOf({ orderMultiple: 12, minQuantity: 24 })).toBe(24);
    });

    it('n’a pas d’effet au poids, ni à 1', () => {
      expect(pieceMultipleOf({ ...byWeight(100, null), orderMultiple: 12 })).toBeNull();
      expect(stepOf({ orderMultiple: 1 })).toBe(1);
    });
  });

  describe('typedQuantity — la saisie suit les crans des boutons', () => {
    const minimumSix: SaleTerms = { minQuantity: 6 };

    it('rend la valeur tapée telle quelle pour une pièce sans minimum', () => {
      expect(typedQuantity(piece, 12)).toBe(12);
    });

    it('retire la ligne sur vide, zéro ou négatif', () => {
      expect(typedQuantity(piece, null)).toBe(0);
      expect(typedQuantity(piece, 0)).toBe(0);
      expect(typedQuantity(piece, -3)).toBe(0);
    });

    it('arrondit une pièce décimale au cran supérieur', () => {
      expect(typedQuantity(piece, 2.4)).toBe(3);
    });

    it('monte au minimum de pièces sous lui', () => {
      expect(typedQuantity(minimumSix, 3)).toBe(6);
      expect(typedQuantity(minimumSix, 8)).toBe(8);
    });

    it('au poids, monte au premier multiple du pas qui atteint le minimum', () => {
      expect(typedQuantity(byWeight(250, 400), 100)).toBe(500);
      expect(typedQuantity(byWeight(250, 400), 600)).toBe(750);
      expect(typedQuantity(byWeight(250, null), 250)).toBe(250);
    });

    it("n'admet rien au poids sans pas", () => {
      expect(typedQuantity(byWeight(null, null), 500)).toBe(0);
    });

    it('redescend au dernier cran sous le plafond du jour', () => {
      expect(typedQuantity(piece, 20, 7)).toBe(7);
      expect(typedQuantity(byWeight(250, 400), 2000, 1100)).toBe(1000);
    });

    it('ne laisse rien prendre quand le plafond est sous la première quantité', () => {
      expect(typedQuantity(minimumSix, 10, 4)).toBe(0);
    });
  });
});
