import {
  fulfillmentLabel,
  isPricedOrder,
  orderStatusLabel,
  orderStatusVariant,
  settlementStatusLabel,
  settlementStatusVariant,
} from '../order-format';

describe('orderStatusLabel — plan E7 reliquat', () => {
  it('dit « En partie retirée », en attente : un reste n’est pas encore parti', () => {
    expect(orderStatusLabel({ status: 'partially_handed_over' })).toBe('En partie retirée');
    expect(orderStatusVariant('partially_handed_over')).toBe('warning');
  });
});

describe('orderStatusLabel — une commande close selon son mode', () => {
  it('dit « Livrée » pour une livraison et « Retirée » pour un retrait', () => {
    expect(orderStatusLabel({ status: 'fulfilled', fulfillmentMethod: 'delivery' })).toBe('Livrée');
    expect(orderStatusLabel({ status: 'fulfilled', fulfillmentMethod: 'pickup' })).toBe('Retirée');
  });
});

describe('orderStatusLabel — une annulation nomme son auteur', () => {
  it('dit qui a annulé, et « Annulée » seul pour une annulation automatique', () => {
    expect(orderStatusLabel({ status: 'cancelled', cancelledBy: 'staff' })).toBe(
      'Annulée par l’équipe',
    );
    expect(orderStatusLabel({ status: 'cancelled', cancelledBy: 'customer' })).toBe(
      'Annulée par le client',
    );
    expect(orderStatusLabel({ status: 'cancelled', cancelledBy: null })).toBe('Annulée');
  });
});

describe('orderStatusLabel — la commande que le client n’est pas venu retirer', () => {
  it('dit « Non retirée », en échec comme une annulée', () => {
    expect(orderStatusLabel({ status: 'no_show' })).toBe('Non retirée');
    expect(orderStatusVariant('no_show')).toBe('alert');
  });
});

describe('settlementStatusLabel — une commande à régler à la caisse de la boutique', () => {
  it('dit « À régler en boutique », jamais « au compte » ni « payée »', () => {
    const order = { paymentStatus: 'not_required', settlement: 'shop_till' } as const;

    expect(settlementStatusLabel(order)).toBe('À régler en boutique');
    expect(settlementStatusVariant(order)).toBe('neutral');
  });

  it('dit « Prépayé en boutique » et « Prépayé — application tierce », jamais « au compte »', () => {
    expect(
      settlementStatusLabel({ paymentStatus: 'not_required', settlement: 'shop_till_prepaid' }),
    ).toBe('Prépayé en boutique');
    expect(
      settlementStatusLabel({ paymentStatus: 'not_required', settlement: 'third_party_app' }),
    ).toBe('Prépayé — application tierce');
  });

  it('🔴 dit « Offerte » pour une commande offerte, jamais « au compte »', () => {
    const order = { paymentStatus: 'not_required', settlement: 'offered' } as const;

    expect(settlementStatusLabel(order)).toBe('Offerte');
    expect(settlementStatusVariant(order)).toBe('neutral');
  });

  it('🔴 dit « Commande interne » pour un de nos restaurants, jamais « Offerte »', () => {
    const order = { paymentStatus: 'not_required', settlement: 'in_house' } as const;

    expect(settlementStatusLabel(order)).toBe('Commande interne — sans facturation');
    expect(settlementStatusVariant(order)).toBe('neutral');
  });

  it('garde le libellé du règlement pour toute autre commande', () => {
    expect(settlementStatusLabel({ paymentStatus: 'not_required', settlement: 'account' })).toBe(
      'Au compte — à facturer',
    );
    expect(settlementStatusLabel({ paymentStatus: 'paid', settlement: 'paid' })).toBe('Payée');
  });
});

/** Régression : la fiche de commande disait « Retrait au laboratoire » quel que soit le point. */
describe('fulfillmentLabel — le point de retrait nommé', () => {
  it('nomme le point choisi', () => {
    expect(fulfillmentLabel('pickup', 'La Folie Bakery')).toBe('Retrait · La Folie Bakery');
  });

  it('dit « Retrait » seul quand le point n’a pas de nom', () => {
    expect(fulfillmentLabel('pickup')).toBe('Retrait');
    expect(fulfillmentLabel('pickup', '  ')).toBe('Retrait');
    expect(fulfillmentLabel('pickup', null)).toBe('Retrait');
  });

  it('dit la livraison, sans point', () => {
    expect(fulfillmentLabel('delivery', 'La Folie Bakery')).toBe('Livraison par coursier');
  });
});

describe('isPricedOrder — une commande interne ne montre aucun prix', () => {
  it('tait les prix d’une commande interne, et d’elle seule', () => {
    expect(isPricedOrder({ settlement: 'in_house' })).toBe(false);
    for (const settlement of ['paid', 'account', 'offered', 'shop_till'] as const) {
      expect(isPricedOrder({ settlement })).toBe(true);
    }
  });
});

describe('settlementStatusLabel — facturée hors de l’application', () => {
  it('dit où elle se facture, jamais « réglée » ni « à régler »', () => {
    const order = { paymentStatus: 'not_required', settlement: 'billed_outside' } as const;

    expect(settlementStatusLabel(order)).toBe('Facturée hors de l’application');
    expect(settlementStatusVariant(order)).toBe('neutral');
  });
});
