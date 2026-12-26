import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/**
 * **Les phrases des commandes et de la production** (lot D du plan des phrases
 * du journal) : la forme courante de chaque charge, et ses formes d'avant le
 * lot B quand il y en a.
 */

function fact(overrides: Partial<FactInput> & Pick<FactInput, 'type'>): FactInput {
  return {
    payload: {},
    subjectType: overrides.type.slice(0, overrides.type.lastIndexOf('.')),
    subjectId: 'sujet_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
    ...overrides,
  };
}

/** Les espaces insécables des nombres français, rendus lisibles pour l'assertion. */
function sentence(input: FactInput): string {
  return renderFact(input).sentence.replace(/\s/gu, ' ');
}

function row(input: FactInput, label: string): string | undefined {
  return renderFact(input)
    .detail.find((candidate) => candidate.label === label)
    ?.value.replace(/\s/gu, ' ');
}

describe('la passation d’une commande (order.placed)', () => {
  const placed = (actorName: string, subjectLabel?: string): FactInput =>
    fact({
      type: 'order.placed',
      subjectType: 'user',
      actorName,
      actorType: 'customer',
      payload: {
        ...(subjectLabel === undefined ? {} : { subjectLabel }),
        orderId: 'ord_1',
        orderNumber: 'ORD-142',
        companyId: null,
        totalCents: 1_250,
      },
    });

  it('met l’auteur en sujet, et ne répète pas le client quand c’est lui', () => {
    expect(sentence(placed('Jean Dupont', 'Jean Dupont'))).toBe(
      'Jean Dupont a passé la commande ORD-142',
    );
    expect(renderFact(placed('Jean Dupont', 'Jean Dupont')).namesActor).toBe(true);
  });

  it('nomme le client quand l’équipe commande pour lui', () => {
    expect(sentence({ ...placed('Colette Martin', 'Jean Dupont'), actorType: 'staff' })).toBe(
      'Colette Martin a passé la commande ORD-142 pour Jean Dupont',
    );
  });
});

describe('l’abandon du règlement (order.abandoned)', () => {
  const abandoned = (outcome: string): FactInput =>
    fact({
      type: 'order.abandoned',
      subjectType: 'user',
      actorName: 'Jean Dupont',
      actorType: 'customer',
      payload: { subjectLabel: 'Jean Dupont', orderId: 'ord_1', orderNumber: 'ORD-142', outcome },
    });

  it('dit que la commande d’un particulier est annulée', () => {
    expect(sentence(abandoned('cancelled'))).toBe(
      'Jean Dupont a abandonné le règlement de la commande ORD-142 : elle est annulée',
    );
  });

  it('dit que la commande d’un pro reste à régler', () => {
    expect(sentence(abandoned('failed'))).toBe(
      'Jean Dupont a abandonné le règlement de la commande ORD-142 : elle reste à régler',
    );
  });

  it('laisse au détail une issue qu’elle ne connaît pas', () => {
    expect(sentence(abandoned('constructor'))).toBe(
      'Jean Dupont a abandonné le règlement de la commande ORD-142',
    );
  });
});

describe('les réglages du retrait, de la livraison et des heures limites', () => {
  it('met l’auteur en sujet d’une zone, d’un point de retrait, de ses créneaux', () => {
    expect(
      sentence(
        fact({ type: 'delivery_zone.created', payload: { subjectLabel: 'Paris', label: 'Paris' } }),
      ),
    ).toBe('Colette Martin a créé la zone de livraison « Paris »');
    expect(sentence(fact({ type: 'delivery_zone.removed', payload: {} }))).toBe(
      'Colette Martin a supprimé une zone de livraison',
    );
    expect(
      sentence(fact({ type: 'pickup_address.default_set', payload: { subjectLabel: 'Halles' } })),
    ).toBe('Colette Martin a désigné le point de retrait « Halles » comme point par défaut');
    expect(
      sentence(
        fact({
          type: 'public_pickup_schedule.updated',
          payload: {
            subjectLabel: 'Halles',
            label: 'Halles',
            ruleCount: 1,
            closureCount: 0,
            configured: true,
          },
        }),
      ),
    ).toBe('Colette Martin a réglé les créneaux publics du point de retrait « Halles » (1 plage)');
  });

  it('dit la source des fenêtres d’une zone, et le nombre de plages générées', () => {
    const rule = {
      weekday: null,
      startTime: '06:00',
      endTime: '09:00',
      slotMinutes: 60,
      badge: null,
    };
    expect(
      sentence(
        fact({
          type: 'delivery_zone.windows_updated',
          payload: { subjectLabel: 'Paris', windowSource: 'generated', rules: [rule] },
        }),
      ),
    ).toBe(
      'Colette Martin a réglé les fenêtres de livraison de la zone de livraison « Paris » : générées par la grille (1 plage)',
    );
    expect(
      sentence(
        fact({
          type: 'delivery_zone.windows_updated',
          payload: { subjectLabel: 'Paris', windowSource: 'commercial', rules: [rule] },
        }),
      ),
    ).toBe(
      'Colette Martin a réglé les fenêtres de livraison de la zone de livraison « Paris » : celles du commercial',
    );
  });

  it('dit l’heure limite posée, portée, supprimée', () => {
    const rule = {
      pickupAddress: null,
      weekday: null,
      daysBefore: 1,
      time: '17:30',
      graceMinutes: 0,
    };

    expect(sentence(fact({ type: 'order_cutoff.created', payload: rule }))).toBe(
      'Colette Martin a posé une heure limite à 17:30',
    );
    expect(sentence(fact({ type: 'order_cutoff.removed', payload: rule }))).toBe(
      'Colette Martin a supprimé l’heure limite de 17:30',
    );
    expect(sentence(fact({ type: 'order_cutoff.removed', payload: {} }))).toBe(
      'Colette Martin a supprimé une heure limite',
    );
  });
});

describe('le retrait d’une commande (order.handed_over)', () => {
  const current = fact({
    type: 'order.handed_over',
    subjectType: 'user',
    actorName: 'Hugo Heynard',
    payload: {
      subjectLabel: 'Jean Dupont',
      orderId: 'ord_1',
      orderNumber: 'ORD-7',
      handedOverBy: { id: 'stf_1', name: 'Cécile Martin' },
      handedOverAt: '2026-09-19T08:00:00.000Z',
      via: 'scan',
    },
  });

  it('nomme la fiche qui a validé le retrait, et comment', () => {
    expect(sentence(current)).toBe(
      'Cécile Martin a validé le retrait de la commande ORD-7 en scannant le QR du client — Jean Dupont',
    );
    expect(renderFact(current).namesActor).toBe(false);
    expect(row(current, 'Par')).toBeUndefined();
  });

  it('dit une saisie à la main', () => {
    const manual = { ...current, payload: { ...current.payload, via: 'manual' } };

    expect(sentence(manual)).toBe(
      'Cécile Martin a validé le retrait de la commande ORD-7 à la main, sans le QR — Jean Dupont',
    );
  });

  it('nomme l’auteur de la ligne quand une ligne ancienne ne cite que l’identifiant', () => {
    const old = fact({
      type: 'order.handed_over',
      subjectType: 'user',
      actorName: 'Cécile Martin',
      payload: {
        orderId: 'ord_1',
        orderNumber: 'ORD-7',
        handedOverBy: 'stf_1',
        handedOverAt: '2026-09-19T08:00:00.000Z',
        via: 'scan',
      },
    });

    expect(sentence(old)).toBe(
      'Cécile Martin a validé le retrait de la commande ORD-7 en scannant le QR du client',
    );
    expect(renderFact(old).namesActor).toBe(true);
    // « Retrait », jamais « remise » : ce mot ne désigne que la réduction de prix.
    expect(row(old, 'Retrait validé par')).toBe('(identifiant stf_1)');
    expect(row(old, 'Retirée le')).toBeDefined();
  });
});

describe('les dérogations d’heure limite', () => {
  const decision = {
    company: { id: 'co_1', name: 'Café des Halles' },
    fulfillmentDate: '2026-09-19',
    reason: 'Livraison oubliée',
  };

  it('dit le client et la journée ; le motif reste au détail', () => {
    const granted = fact({ type: 'order_cutoff_waiver.granted', payload: decision });

    expect(sentence(granted)).toBe(
      'Colette Martin a accordé une dérogation à l’heure limite au client « Café des Halles » pour le 19 septembre 2026',
    );
    expect(row(granted, 'Motif')).toBe('Livraison oubliée');
  });

  it('dit le retrait d’une dérogation', () => {
    expect(sentence(fact({ type: 'order_cutoff_waiver.revoked', payload: decision }))).toBe(
      'Colette Martin a retiré la dérogation à l’heure limite accordée au client « Café des Halles » pour le 19 septembre 2026',
    );
  });

  it('ne cite le client que par son identifiant sur une ligne d’avant le lot B', () => {
    const old = fact({
      type: 'order_cutoff_waiver.granted',
      payload: { companyId: 'co_1', fulfillmentDate: '2026-09-19', reason: 'Oubli' },
    });

    expect(sentence(old)).toBe(
      'Colette Martin a accordé une dérogation à l’heure limite à un client (identifiant co_1) pour le 19 septembre 2026',
    );
    expect(row(old, 'Client')).toBeUndefined();
  });
});

describe('la surtaxe de retard', () => {
  const fiveEuros = { fee: { mode: 'amount', cents: 500 }, vatRatePercent: 20 };
  const tenPercent = { fee: { mode: 'percent', bp: 1_000 }, vatRatePercent: 5.5 };

  it('dit une première pose, montant HT et taux', () => {
    expect(
      sentence(fact({ type: 'order_late_fee.set', payload: { before: null, after: fiveEuros } })),
    ).toBe('Colette Martin a posé la surtaxe de retard : 5,00 € HT (TVA 20 %)');
  });

  it('dit l’avant et l’après d’un changement', () => {
    const changed = fact({
      type: 'order_late_fee.set',
      payload: { before: fiveEuros, after: tenPercent },
    });

    expect(sentence(changed)).toBe(
      'Colette Martin a passé la surtaxe de retard de 5,00 € HT (TVA 20 %) à 10 % du sous-total (TVA 5,5 %)',
    );
    expect(renderFact(changed).detail).toEqual([]);
  });

  it('dit ce que valait la surtaxe retirée', () => {
    expect(sentence(fact({ type: 'order_late_fee.cleared', payload: { before: fiveEuros } }))).toBe(
      'Colette Martin a retiré la surtaxe de retard, qui était de 5,00 € HT (TVA 20 %) : les dérogations ne coûtent plus rien',
    );
  });
});

describe('la TVA de la livraison', () => {
  it('dit l’avant → après du mode', () => {
    const changed = fact({
      type: 'order_delivery_vat.mode_set',
      payload: { before: 'standard', after: 'follows_goods' },
    });

    expect(sentence(changed)).toBe(
      'Colette Martin a changé la TVA de la livraison : taux normal (20 %) → au prorata des produits',
    );
    expect(renderFact(changed).detail).toEqual([]);
  });
});

describe('la journée de production', () => {
  it('dit la date en français, jamais l’ISO du libellé', () => {
    const closed = fact({
      type: 'production_day.closed',
      subjectId: '2026-09-19',
      payload: { subjectLabel: '2026-09-19', serviceDay: '2026-09-19', absorbed: 12 },
    });

    expect(sentence(closed)).toBe(
      'Colette Martin a arrêté le plan du 19 septembre 2026 : 12 commandes inscrites',
    );
    expect(renderFact(closed).detail).toEqual([]);
  });

  it('dit un arrêt automatique sans auteur : « automatiquement », jamais « Le système »', () => {
    const closed = fact({
      type: 'production_day.closed',
      subjectId: '2026-09-19',
      payload: {
        subjectLabel: '2026-09-19',
        serviceDay: '2026-09-19',
        absorbed: 3,
        automatic: true,
      },
    });

    expect(sentence(closed)).toBe(
      'Le plan du 19 septembre 2026 a été arrêté automatiquement : 3 commandes inscrites',
    );
    expect(renderFact(closed).detail).toEqual([]);
    expect(renderFact(closed).namesActor).toBe(true);
  });

  it('dit une reprise, au singulier quand il le faut, sur une ligne d’avant le lot B', () => {
    const retaken = fact({
      type: 'production_day.retaken',
      payload: { serviceDay: '2026-09-19', absorbed: 1 },
    });

    expect(sentence(retaken)).toBe(
      'Colette Martin a repris le plan du 19 septembre 2026 : 1 commande ajoutée',
    );
  });
});

describe('le contenant d’un article', () => {
  const plaque = { unitsPerContainer: 12, singular: 'plaque', plural: 'plaques' };
  const tourneau = { unitsPerContainer: 6, singular: 'tourneau', plural: 'tourneaux' };

  it('dit une première pose, l’article par son SKU', () => {
    const set = fact({
      type: 'production_container.set',
      subjectId: 'TAR-001',
      payload: { subjectLabel: 'TAR-001', before: null, after: plaque },
    });

    expect(sentence(set)).toBe(
      'Colette Martin a réglé le contenant de l’article TAR-001 : 12 unités par plaque',
    );
    expect(renderFact(set).detail).toEqual([]);
  });

  it('dit l’avant et l’après, et un pluriel qui ne se devine pas', () => {
    expect(
      sentence(
        fact({
          type: 'production_container.set',
          payload: { subjectLabel: 'TAR-001', before: plaque, after: tourneau },
        }),
      ),
    ).toBe(
      'Colette Martin a réglé le contenant de l’article TAR-001 : de 12 unités par plaque à 6 unités par tourneau (au pluriel « tourneaux »)',
    );
  });

  it('nomme l’article par l’identifiant du sujet — son SKU — sur une ligne d’avant le lot B', () => {
    const removed = fact({
      type: 'production_container.removed',
      subjectId: 'TAR-001',
      payload: { before: plaque },
    });

    expect(sentence(removed)).toBe(
      'Colette Martin a retiré le contenant de l’article TAR-001, qui était de 12 unités par plaque',
    );
  });
});

describe('l’ouverture de la livraison par clientèle', () => {
  const updated = (
    openToB2b: boolean,
    openToB2c: boolean,
    previous: { openToB2b: boolean; openToB2c: boolean },
  ): FactInput =>
    fact({ type: 'delivery_availability.updated', payload: { openToB2b, openToB2c, previous } });

  /** Régression : la phrase disait « a réglé l’ouverture… » et laissait au détail ce qui avait bougé. */
  it('dit ce qui a été ouvert et ce qui a été fermé', () => {
    const input = updated(false, true, { openToB2b: true, openToB2c: false });

    expect(sentence(input)).toBe(
      'Colette Martin a ouvert la livraison aux particuliers et l’a fermée aux professionnels',
    );
    expect(renderFact(input).detail).toEqual([]);
  });

  it('dit ce qui a changé, puis ce qui reste', () => {
    expect(sentence(updated(true, true, { openToB2b: false, openToB2c: true }))).toBe(
      'Colette Martin a ouvert la livraison aux professionnels ; elle reste ouverte aux particuliers',
    );
    expect(sentence(updated(true, false, { openToB2b: true, openToB2c: true }))).toBe(
      'Colette Martin a fermé la livraison aux particuliers ; elle reste ouverte aux professionnels',
    );
  });

  it('dit les deux clientèles ensemble quand elles bougent dans le même sens', () => {
    expect(sentence(updated(true, true, { openToB2b: false, openToB2c: false }))).toBe(
      'Colette Martin a ouvert la livraison aux professionnels et aux particuliers',
    );
    expect(sentence(updated(false, false, { openToB2b: true, openToB2c: true }))).toBe(
      'Colette Martin a fermé la livraison aux professionnels et aux particuliers',
    );
  });

  it('dit un réglage enregistré sans changement, avec l’état de chacune', () => {
    expect(sentence(updated(true, false, { openToB2b: true, openToB2c: false }))).toBe(
      'Colette Martin a réglé la livraison sans la changer : ouverte aux professionnels, fermée aux particuliers',
    );
  });

  it('retombe sur la phrase générale, le détail disant tout, si la charge est incomplète', () => {
    const partial = fact({
      type: 'delivery_availability.updated',
      payload: { openToB2b: true, openToB2c: false },
    });

    expect(sentence(partial)).toBe(
      'Colette Martin a réglé l’ouverture de la livraison par clientèle',
    );
    expect(row(partial, 'Ouverte aux professionnels')).toBeDefined();
  });
});

describe('la flotte et le départ des tournées (delivery_vehicle.*, delivery_departure.*)', () => {
  it('nomme le véhicule et sa plaque à l’ajout comme au retrait', () => {
    const payload = { subjectLabel: 'Kangoo blanc', plate: 'AB-123-CD' };
    expect(sentence(fact({ type: 'delivery_vehicle.added', payload }))).toBe(
      'Colette Martin a ajouté le véhicule « Kangoo blanc » (AB-123-CD) à la flotte',
    );
    expect(sentence(fact({ type: 'delivery_vehicle.retired', payload }))).toBe(
      'Colette Martin a retiré le véhicule « Kangoo blanc » (AB-123-CD) de la flotte',
    );
    expect(sentence(fact({ type: 'delivery_vehicle.reactivated', payload }))).toBe(
      'Colette Martin a remis en service le véhicule « Kangoo blanc » (AB-123-CD)',
    );
  });

  it('dit la correction d’un véhicule, de l’ancienne identité à la nouvelle', () => {
    expect(
      sentence(
        fact({
          type: 'delivery_vehicle.corrected',
          payload: {
            subjectLabel: 'Kangoo blanc',
            before: { name: 'Kangoo', plate: 'AB-123-CD' },
            after: { name: 'Kangoo blanc', plate: 'AB-123-CE' },
          },
        }),
      ),
    ).toBe(
      'Colette Martin a corrigé le véhicule « Kangoo blanc » : de Kangoo (AB-123-CD) à Kangoo blanc (AB-123-CE)',
    );
  });

  it('dit le premier choix du départ, puis son déplacement', () => {
    const point = { id: 'pa_2', name: 'Labo Bastille' };
    expect(
      sentence(
        fact({
          type: 'delivery_departure.chosen',
          payload: { subjectLabel: 'Labo Bastille', point, previous: null },
        }),
      ),
    ).toBe(
      'Colette Martin a choisi le point de retrait « Labo Bastille » comme départ des tournées ; c’était le point par défaut',
    );
    expect(
      sentence(
        fact({
          type: 'delivery_departure.chosen',
          payload: { subjectLabel: 'Labo Bastille', point, previous: 'pa_1' },
        }),
      ),
    ).toBe(
      'Colette Martin a choisi le point de retrait « Labo Bastille » comme départ des tournées ; c’était un point de retrait (identifiant pa_1)',
    );
  });
});

describe('l’annulation par l’équipe (order.cancelled)', () => {
  const current = fact({
    type: 'order.cancelled',
    subjectType: 'user',
    actorName: 'Système',
    payload: {
      subjectLabel: 'Jean Dupont',
      orderId: 'ord_1',
      orderNumber: 'ORD-7',
      cancelledBy: { id: 'stf_1', name: 'Cécile Martin' },
      reason: 'Commande passée en double',
      regime: 'due',
      voucher: null,
    },
  });

  it('nomme la fiche qui a annulé, et garde le motif au détail', () => {
    expect(sentence(current)).toBe('Cécile Martin a annulé la commande ORD-7 — Jean Dupont');
    expect(renderFact(current).namesActor).toBe(false);
    expect(row(current, 'Motif')).toBe('Commande passée en double');
    expect(row(current, 'Ce qui était dû')).toBe('Carte non réglée, paiement fermé chez Stripe');
  });

  it('nomme l’auteur de la ligne quand la fiche n’est citée que par son identifiant', () => {
    const bare = { ...current, payload: { ...current.payload, cancelledBy: 'stf_1' } };

    expect(renderFact(bare).namesActor).toBe(true);
    expect(row(bare, 'Annulée par')).toBe('(identifiant stf_1)');
  });

  it('dit au détail ce qu’il est advenu du bon de fidélité (lot C3b)', () => {
    const merged = {
      ...current,
      payload: {
        ...current.payload,
        regime: 'free',
        voucher: {
          outcome: 'merged',
          voucherValueCents: 1_200,
          remainderValueCents: 450,
          expiresAt: '2030-11-30T12:00:00.000Z',
        },
      },
    };

    expect(sentence(merged)).toBe('Cécile Martin a annulé la commande ORD-7 — Jean Dupont');
    expect(renderFact(merged).unlabelled).toEqual([]);
    expect(row(merged, 'Bon de fidélité › Issue')).toBe('Rendu, reliquat refondu dedans');
    expect(row(merged, 'Bon de fidélité › Valeur du reliquat')).toBe('4,50 €');
  });

  const byCustomer = {
    ...current,
    payload: {
      ...current.payload,
      cancelledBy: null,
      reason: null,
      cancelledByKind: 'customer',
      cancelledByCustomer: { id: 'usr_1', name: 'Jean D.' },
      reasonCode: 'wrong_date',
      policy: { hoursBefore: 24 },
    },
  };

  it('nomme le client qui a annulé lui-même (lot C6), motif et délai au détail', () => {
    expect(sentence(byCustomer)).toBe('Jean D. a annulé sa commande ORD-7 — Jean Dupont');
    expect(renderFact(byCustomer).namesActor).toBe(false);
    expect(renderFact(byCustomer).unlabelled).toEqual([]);
    expect(row(byCustomer, 'Motif choisi')).toBe('Mauvaise date');
  });

  it('dit « un client invité » pour une annulation par le lien du courriel', () => {
    const guest = {
      ...byCustomer,
      payload: { ...byCustomer.payload, cancelledByKind: 'guest', cancelledByCustomer: undefined },
    };

    expect(sentence(guest)).toBe('Un client invité a annulé sa commande ORD-7 — Jean Dupont');
  });
});

describe('la modification d’une commande (order.revised)', () => {
  const byStaff = fact({
    type: 'order.revised',
    subjectType: 'user',
    actorName: 'Système',
    payload: {
      subjectLabel: 'Jean Dupont',
      orderId: 'ord_1',
      orderNumber: 'ORD-7',
      revision: 1,
      revisedBy: { id: 'stf_1', name: 'Cécile Martin' },
      changes: ['lines', 'date'],
      totalBeforeCents: 2_110,
      totalAfterCents: 3_165,
    },
  });

  it('nomme la fiche qui a modifié, et garde les changements au détail', () => {
    expect(sentence(byStaff)).toBe('Cécile Martin a modifié la commande ORD-7 — Jean Dupont');
    expect(row(byStaff, 'Modifications')).toContain('Articles et quantités');
    expect(row(byStaff, 'Total avant (TTC)')).toBeDefined();
    expect(row(byStaff, 'Total après (TTC)')).toBeDefined();
  });

  it('dit « sa commande » quand c’est le client qui l’a modifiée', () => {
    const byCustomer = {
      ...byStaff,
      payload: {
        ...byStaff.payload,
        revisedBy: null,
        revisedByCustomer: { id: 'usr_1', name: 'Jean Dupont' },
      },
    };

    expect(sentence(byCustomer)).toContain('Jean Dupont a modifié sa commande ORD-7');
  });
});

describe('le départ incomplet décidé (order.shortfall_decided)', () => {
  const decided = fact({
    type: 'order.shortfall_decided',
    subjectType: 'user',
    actorName: 'Système',
    payload: {
      subjectLabel: 'Jean Dupont',
      orderId: 'ord_1',
      orderNumber: 'ORD-7',
      decidedBy: { id: 'stf_1', name: 'Cécile Martin' },
      departing: [{ sku: 'CRO', quantity: 9 }],
      remainder: 'abandoned',
    },
  });

  it('nomme la fiche qui a décidé, et garde ce qui part et le reste au détail', () => {
    expect(sentence(decided)).toBe(
      'Cécile Martin a décidé d’un départ incomplet pour la commande ORD-7 — Jean Dupont',
    );
    expect(row(decided, 'Le reste')).toBe('Abandonné, non relivré');
    expect(row(decided, 'Ce qui part')).toBeDefined();
  });
});

describe('la correction d’un engagement budgétaire (order.budget_commitment_corrected)', () => {
  const corrected = fact({
    type: 'order.budget_commitment_corrected',
    subjectType: 'user',
    actorName: 'Système',
    payload: {
      subjectLabel: 'Armée de terre',
      orderId: 'ord_1',
      orderNumber: 'ORD-7',
      correctedBy: { id: 'stf_1', name: 'Cécile Martin' },
      before: null,
      after: { number: '1300012345', serviceCode: 'SRV-01' },
    },
  });

  it('nomme la fiche, la commande, l’engagement d’avant et d’après', () => {
    expect(sentence(corrected)).toBe(
      'Cécile Martin a corrigé l’engagement de la commande ORD-7 : de aucun à n° 1300012345 · service SRV-01 — Armée de terre',
    );
  });

  it('un code seul se dit seul', () => {
    const codeOnly = {
      ...corrected,
      payload: {
        ...corrected.payload,
        before: { number: '', serviceCode: 'SRV-01' },
        after: { number: 'N-2', serviceCode: 'SRV-01' },
      },
    };
    expect(sentence(codeOnly)).toContain('de service SRV-01 à n° N-2 · service SRV-01');
  });
});

describe('la facture à part d’une commande (order.invoice_separation_changed)', () => {
  const changed = (separate: boolean): FactInput =>
    fact({
      type: 'order.invoice_separation_changed',
      subjectType: 'user',
      actorName: 'Système',
      payload: {
        subjectLabel: 'Hôtel des Alpes',
        orderId: 'ord_1',
        orderNumber: 'ORD-7',
        changedBy: { id: 'stf_1', name: 'Cécile Martin' },
        separate,
      },
    });

  it('dit qui a choisi, et dans quel sens', () => {
    expect(sentence(changed(true))).toBe(
      'Cécile Martin a choisi de facturer à part la commande ORD-7 — Hôtel des Alpes',
    );
    expect(sentence(changed(false))).toBe(
      'Cécile Martin a remis sur la facture habituelle la commande ORD-7 — Hôtel des Alpes',
    );
  });
});

/** Régression : l'historique d'une commande pro disait un total TTC sans le dire. */
describe('la base des totaux dans l’historique d’une commande', () => {
  const placed = (extra: Record<string, unknown>): FactInput =>
    fact({
      type: 'order.placed',
      subjectType: 'user',
      payload: {
        orderId: 'ord_1',
        orderNumber: 'ORD-142',
        companyId: null,
        totalCents: 1_250,
        ...extra,
      },
    });
  const revised = (extra: Record<string, unknown>): FactInput =>
    fact({
      type: 'order.revised',
      subjectType: 'user',
      payload: {
        orderId: 'ord_1',
        orderNumber: 'ORD-7',
        revision: 1,
        revisedBy: { id: 'stf_1', name: 'Cécile Martin' },
        changes: ['lines'],
        totalBeforeCents: 2_110,
        totalAfterCents: 3_165,
        ...extra,
      },
    });
  const labels = (input: FactInput): string[] =>
    renderFact(input).detail.map((candidate) => candidate.label);

  it('une commande pro : le HT seul, étiqueté', () => {
    const pro = placed({ companyId: 'cmp_1', totalPretaxCents: 1_000, clientele: 'pro' });
    expect(row(pro, 'Total HT')).toMatch(/^10,00 €$/u);
    expect(labels(pro)).not.toContain('Total TTC');
    expect(labels(pro)).not.toContain('Clientèle');

    const proRevised = revised({
      pretaxBeforeCents: 2_000,
      pretaxAfterCents: 3_000,
      clientele: 'pro',
    });
    expect(row(proRevised, 'Total avant (HT)')).toMatch(/^20,00 €$/u);
    expect(row(proRevised, 'Total après (HT)')).toMatch(/^30,00 €$/u);
    expect(row(proRevised, 'Total avant (TTC)')).toBeUndefined();
  });

  it('une commande particulier : le TTC seul, étiqueté', () => {
    const particular = placed({ totalPretaxCents: 1_185, clientele: 'public' });
    expect(row(particular, 'Total TTC')).toMatch(/^12,50 €$/u);
    expect(row(particular, 'Total HT')).toBeUndefined();

    const particularRevised = revised({
      pretaxBeforeCents: 2_000,
      pretaxAfterCents: 3_000,
      clientele: 'public',
    });
    expect(row(particularRevised, 'Total après (TTC)')).toMatch(/^31,65 €$/u);
    expect(row(particularRevised, 'Total après (HT)')).toBeUndefined();
  });

  it('un fait écrit avant le HT : son total, qui est le TTC, étiqueté TTC', () => {
    expect(row(placed({ companyId: 'cmp_1' }), 'Total TTC')).toMatch(/^12,50 €$/u);
    expect(row(revised({}), 'Total avant (TTC)')).toMatch(/^21,10 €$/u);
  });
});

describe('la commande offerte (order.offered, order.offer_revalued)', () => {
  const offered = fact({
    type: 'order.offered',
    subjectType: 'user',
    actorName: 'Système',
    payload: {
      subjectLabel: 'Les Mariés',
      orderId: 'ord_1',
      orderNumber: 'ORD-7',
      offeredBy: { id: 'stf_1', name: 'Cécile Martin' },
      nature: 'event',
      offeredTotalCents: 4_200,
      offeredVatCents: 220,
    },
  });

  it('nomme la fiche, la commande, la nature et la valeur TTC', () => {
    expect(sentence(offered).replace(/\s/gu, ' ')).toBe(
      'Cécile Martin a offert la commande ORD-7 (événement), d’une valeur de 42,00 € TTC — Les Mariés',
    );
    expect(row(offered, 'Dont TVA')?.replace(/\s/gu, ' ')).toBe('2,20 €');
  });

  it('dit la valeur revue après une modification', () => {
    const revalued = fact({
      type: 'order.offer_revalued',
      subjectType: 'user',
      payload: {
        subjectLabel: 'Les Mariés',
        orderId: 'ord_1',
        orderNumber: 'ORD-7',
        revision: 1,
        offeredTotalCents: 5_100,
        offeredVatCents: 266,
      },
    });
    expect(sentence(revalued).replace(/\s/gu, ' ')).toContain(
      'La valeur offerte de la commande ORD-7 est maintenant de 51,00 € TTC',
    );
  });
});
