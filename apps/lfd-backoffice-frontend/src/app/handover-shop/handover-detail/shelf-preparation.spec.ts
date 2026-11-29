import type { HandoverQueueEntryView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { gesturesMuted, readyVerdict } from './bag-readiness';
import { shelfPreparationOf } from './shelf-preparation';

/**
 * La préparation en boutique d'une commande prise en vitrine (plan
 * `documentation/commandes/passation/plan-retrait-du-jour-sur-stock.md`,
 * § 3.4) : une étape par produit, cochée d'office à la saisie.
 */

const ENTRY: HandoverQueueEntryView = {
  orderId: 'o',
  reference: 'CMD-1',
  customerLabel: 'Client',
  tradeName: null,
  clientele: 'pro',
  pickupLabel: 'Boutique',
  fulfillmentMethod: 'pickup',
  window: null,
  totalUnits: 13,
  placedAt: '2026-11-29T08:00:00.000Z',
  state: 'ready',
  handedOverAt: null,
  handedOverVia: null,
  readyAt: '2026-11-29T08:00:00.000Z',
  heldForQuality: false,
  fromShelf: true,
};

const LINES = [{ sku: 'VIE-001' }, { sku: 'PAI-002' }];

describe('shelfPreparationOf — chaque produit pris en vitrine', () => {
  it('ne dit rien d’une commande fabriquée : son sac se suit au four et au bac', () => {
    expect(shelfPreparationOf({ ...ENTRY, fromShelf: false }, LINES)).toBeNull();
    expect(shelfPreparationOf({ ...ENTRY, fromShelf: undefined }, LINES)).toBeNull();
    expect(shelfPreparationOf(null, LINES)).toBeNull();
  });

  it('coche d’office chaque produit d’une commande prête dès sa saisie', () => {
    const shelf = shelfPreparationOf(ENTRY, LINES);

    expect(shelf).toMatchObject({ done: 2, total: 2, complete: true });
    expect(shelf?.label).toContain('d’office à la saisie');
    expect([...(shelf?.lines.values() ?? [])]).toEqual([
      { prepared: true, label: 'Vitrine : préparé d’office à la saisie' },
      { prepared: true, label: 'Vitrine : préparé d’office à la saisie' },
    ]);
  });

  it('laisse à préparer une commande que le serveur ne dit pas prête', () => {
    const shelf = shelfPreparationOf({ ...ENTRY, readyAt: null, state: 'expected' }, LINES);

    expect(shelf).toMatchObject({ done: 0, total: 2, complete: false });
    expect(shelf?.lines.get('VIE-001')).toEqual({ prepared: false, label: 'Vitrine : à préparer' });
  });
});

describe('le verdict et les gestes d’une commande prise en vitrine', () => {
  it('dit « prête à remettre » sans parler du fournil', () => {
    const verdict = readyVerdict(ENTRY, null, shelfPreparationOf(ENTRY, LINES));

    expect(verdict).toEqual({
      text: 'Prise sur la vitrine : prête à remettre.',
      tone: 'success',
      icon: 'check',
    });
  });

  it('n’atténue pas les gestes d’une commande préparée, sans fiche de colis', () => {
    expect(gesturesMuted(ENTRY, null, shelfPreparationOf(ENTRY, LINES))).toBe(false);
  });

  it('atténue les gestes tant qu’un produit reste à préparer', () => {
    const waiting = { ...ENTRY, readyAt: null, state: 'expected' as const };

    expect(gesturesMuted(waiting, null, shelfPreparationOf(waiting, LINES))).toBe(true);
  });

  it('la retenue qualité passe devant la vitrine', () => {
    const held = { ...ENTRY, heldForQuality: true };

    expect(readyVerdict(held, null, shelfPreparationOf(held, LINES)).tone).toBe('alert');
    expect(gesturesMuted(held, null, shelfPreparationOf(held, LINES))).toBe(true);
  });
});
