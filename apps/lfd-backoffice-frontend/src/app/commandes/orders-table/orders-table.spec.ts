import { TestBed } from '@angular/core/testing';
import type { AdminOrderRow } from '@lfd/contracts';
import type { SitePaletteEntryView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { OrdersTable } from './orders-table';

/**
 * Le tableau partagé : la liste de toutes les commandes l'ouvre en `wide`
 * (client et jour), l'onglet d'un compte non — et un clic rend la ligne, sans
 * que le tableau sache où elle mène.
 */

function row(over: Partial<AdminOrderRow> = {}): AdminOrderRow {
  return {
    id: 'o_1',
    orderNumber: 'CMD-1',
    placedAt: '2026-10-12T08:00:00.000Z',
    status: 'placed',
    offPlan: false,
    supply: 'planned',
    shortfallReportedAt: null,
    paymentStatus: 'paid',
    settlement: 'paid',
    fulfillmentMethod: 'delivery',
    fulfillmentDay: '2026-10-14',
    clientele: 'public',
    siteId: null,
    pickupLabel: null,
    fulfillmentWindow: null,
    subtotalCents: 1000,
    vatCents: 55,
    totalCents: 1055,
    customerLabel: 'Léa Martin',
    companyId: null,
    companyDisplayName: null,
    origin: 'self_service',
    entryOrigin: null,
    ...over,
  };
}

const ADROIT: SitePaletteEntryView = {
  id: 'site_adroit',
  label: 'Adroit',
  supply: 'on_site',
  isDeparture: true,
  pickupColorB2b: '#1e88e5',
  pickupColorB2c: '#fdd835',
  deliveryColorB2b: '#000080',
  deliveryColorB2c: '#43a047',
  resupplyColor: null,
  transferColor: null,
};

function render(
  rows: readonly AdminOrderRow[],
  wide: boolean,
  palette: readonly SitePaletteEntryView[] = [],
) {
  const fixture = TestBed.createComponent(OrdersTable);
  fixture.componentRef.setInput('palette', palette);
  fixture.componentRef.setInput('rows', rows);
  fixture.componentRef.setInput('caption', 'Commandes');
  fixture.componentRef.setInput('empty', { title: 'Aucune commande' });
  fixture.componentRef.setInput('wide', wide);
  fixture.detectChanges();
  return fixture;
}

function headers(el: HTMLElement): string[] {
  return [...el.querySelectorAll('th')].map((th) => (th.textContent ?? '').trim()).filter(Boolean);
}

describe('OrdersTable', () => {
  it('en large, dit qui a commandé et pour quand', () => {
    const el = render([row()], true).nativeElement as HTMLElement;
    expect(headers(el)).toEqual(
      expect.arrayContaining(['Commande', 'Client', 'Passée le', 'Pour le', 'Total TTC']),
    );
    expect(el.querySelector('fold-badge[data-clientele]')?.textContent).toContain('Particulier');
    expect(el.textContent).toContain('Livraison');
  });

  it("dans un compte, ni client ni jour : c'est le même partout", () => {
    const el = render([row()], false).nativeElement as HTMLElement;
    expect(headers(el)).not.toContain('Client');
    expect(headers(el)).not.toContain('Pour le');
  });

  it('le HT se montre avant le TTC quand on le demande, et seulement alors', () => {
    expect(headers(render([row()], true).nativeElement as HTMLElement)).not.toContain('Total HT');
    const fixture = render([row()], false);
    fixture.componentRef.setInput('withSubtotal', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const all = headers(el);
    expect(all.indexOf('Total HT')).toBe(all.indexOf('Total TTC') - 1);
    expect(el.querySelector('[data-subtotal]')?.textContent).toContain('10,00');
  });

  it('« Pointée » en dernière colonne : une coche verte, ou un tiret', () => {
    const fixture = render([row(), { ...row(), id: 'o2' }], false);
    fixture.componentRef.setInput('pointed', new Set([row().id]));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const all = headers(el);
    expect(all.indexOf('Pointée')).toBe(all.indexOf('Total TTC') + 1);
    expect(el.querySelectorAll('[data-pointed]')).toHaveLength(1);
    expect(el.querySelectorAll('[data-not-pointed]')).toHaveLength(1);
  });

  it('offerte : pas concernée, un rond barré gris ; à total nul ou interne, elle se pointe', () => {
    const fixture = render(
      [
        { ...row(), settlement: 'offered' },
        { ...row(), id: 'o2', settlement: 'free' },
        { ...row(), id: 'o3', settlement: 'in_house' },
      ],
      false,
    );
    fixture.componentRef.setInput('pointed', new Set<string>());
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('[data-pointing-irrelevant]')).toHaveLength(1);
    expect(el.querySelectorAll('[data-not-pointed]')).toHaveLength(2);
  });

  it('le complément d’un geste commercial nomme sa commande d’origine, et lui seul', () => {
    const el = render([row({ gestureOnOrderNumber: 'ORD-548' }), row({ id: 'o_2' })], true)
      .nativeElement as HTMLElement;
    const badges = [...el.querySelectorAll('td [data-gesture-supplement]')];
    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toContain('Geste commercial de ORD-548');
  });

  it('un complément ramené dit « Repris sur », à la place de son geste', () => {
    const el = render(
      [row({ gestureOnOrderNumber: 'ORD-548', movedToOrderNumber: 'ORD-548' }), row({ id: 'o_2' })],
      true,
    ).nativeElement as HTMLElement;
    const badges = [...el.querySelectorAll('td [data-gesture-moved]')];
    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toContain('Repris sur ORD-548');
    expect(el.querySelector('td [data-gesture-supplement]')).toBeNull();
  });

  it('un rattrapage se nomme, avec la commande qu’il complète, et lui seul', () => {
    const el = render(
      [
        row({ catchUp: { kind: 'supplement', originOrderNumber: 'ORD-48' } }),
        row({ id: 'o_2', catchUp: { kind: 'substitution', originOrderNumber: 'ORD-49' } }),
        row({ id: 'o_3' }),
      ],
      true,
    ).nativeElement as HTMLElement;
    const badges = [...el.querySelectorAll('td [data-catch-up]')];
    expect(badges).toHaveLength(2);
    expect(badges[0]?.textContent).toContain('Articles en plus de ORD-48');
    expect(badges[1]?.textContent).toContain('Remplacement de ORD-49');
  });

  it('sans lecture du pointage, la colonne se tait', () => {
    expect(headers(render([row()], false).nativeElement as HTMLElement)).not.toContain('Pointée');
  });

  it('« Par carte » suit « Payée » quand la commande a été réglée en ligne', () => {
    const paid = render([{ ...row(), settlement: 'paid', paymentStatus: 'paid' }], true)
      .nativeElement as HTMLElement;
    expect(paid.querySelector('[data-paid-by-card]')?.textContent).toContain('Par carte');

    const account = render(
      [{ ...row(), settlement: 'account', paymentStatus: 'not_required' }],
      true,
    ).nativeElement as HTMLElement;
    expect(account.querySelector('[data-paid-by-card]')).toBeNull();
  });

  it('un sous-compte dit son compte principal sous la raison sociale', () => {
    const el = render(
      [row({ companyDisplayName: 'Chalet Tutelière', parentCompanyDisplayName: 'Hip Hideout' })],
      true,
    ).nativeElement as HTMLElement;
    expect(el.querySelector('[data-sub-account-of]')?.textContent).toContain(
      'Sous-compte de Hip Hideout',
    );
    expect(
      (render([row()], true).nativeElement as HTMLElement).querySelector('[data-sub-account-of]'),
    ).toBeNull();
  });

  it("une commande d'avant la distinction n'a pas de badge de clientèle", () => {
    const el = render([row({ clientele: null })], true).nativeElement as HTMLElement;
    expect(el.querySelector('fold-badge[data-clientele]')).toBeNull();
  });

  it('sépare le jour et le mode : « Pour le » ne dit plus que le jour', () => {
    const el = render([row()], true).nativeElement as HTMLElement;
    expect(headers(el)).toEqual(expect.arrayContaining(['Pour le', 'Mode']));
    expect(el.querySelector('[data-mode]')?.textContent?.trim()).toBe('Livraison');
  });

  it('un retrait dit son site, à la couleur de sa catégorie', () => {
    const el = render(
      [row({ fulfillmentMethod: 'pickup', siteId: ADROIT.id, clientele: 'pro' })],
      true,
      [ADROIT],
    ).nativeElement as HTMLElement;
    const swatch = el.querySelector<HTMLElement>('[data-mode] .ls-swatch');
    expect(swatch?.textContent?.trim()).toBe('Retrait Adroit');
    expect(swatch?.style.backgroundColor).toBe('rgb(30, 136, 229)');
  });

  it('une livraison prend la couleur du site de départ, par clientèle', () => {
    const el = render([row()], true, [ADROIT]).nativeElement as HTMLElement;
    expect(el.querySelector<HTMLElement>('[data-mode] .ls-swatch')?.style.backgroundColor).toBe(
      'rgb(67, 160, 71)',
    );
  });

  it("un retrait sans site connu (d'avant S2) : « Retrait », teinte neutre", () => {
    const el = render([row({ fulfillmentMethod: 'pickup', siteId: null })], true, [ADROIT])
      .nativeElement as HTMLElement;
    const swatch = el.querySelector<HTMLElement>('[data-mode] .ls-swatch');
    expect(swatch?.textContent?.trim()).toBe('Retrait');
    expect(swatch?.classList.contains('is-neutral')).toBe(true);
  });

  it('un retrait sans site dans son snapshot dit le point figé, en teinte neutre', () => {
    const el = render(
      [
        row({
          fulfillmentMethod: 'pickup',
          siteId: null,
          pickupLabel: 'Boutique',
          clientele: 'public',
        }),
      ],
      true,
      [ADROIT],
    ).nativeElement as HTMLElement;
    const swatch = el.querySelector<HTMLElement>('[data-mode] .ls-swatch');
    expect(swatch?.textContent?.trim()).toBe('Retrait Boutique');
    expect(swatch?.classList.contains('is-neutral')).toBe(true);
  });

  it("empile l'heure sous le jour : passation à Paris, et le créneau du service", () => {
    const el = render(
      [row({ fulfillmentWindow: { start: '09:00', end: '11:00', source: 'override' } })],
      true,
    ).nativeElement as HTMLElement;
    expect(el.querySelector('[data-placed] .ot-time')?.textContent?.trim()).toBe('10:00');
    expect(el.querySelector('[data-service] .ot-time')?.textContent?.trim()).toBe('09:00 – 11:00');
  });

  it('sans créneau figé, « Pour le » ne dit que le jour', () => {
    const el = render([row()], true).nativeElement as HTMLElement;
    expect(el.querySelector('[data-service] .ot-time')).toBeNull();
  });

  it('rend la ligne cliquée', () => {
    const fixture = render([row()], true);
    const opened: AdminOrderRow[] = [];
    fixture.componentInstance.opened.subscribe((r) => opened.push(r));
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('tbody tr')?.click();
    expect(opened.map((r) => r.id)).toEqual(['o_1']);
  });

  /** Lot O3 (`plan-reglages-commandes.md` §8.3) : reçue sur un plan arrêté, pas reprise. */
  it('dit qui a annulé : l’équipe, le client, ou rien de plus pour une annulation automatique', () => {
    for (const [cancelledBy, label] of [
      ['staff', 'Annulée par l’équipe'],
      ['customer', 'Annulée par le client'],
      [null, 'Annulée'],
    ] as const) {
      const el = render([row({ status: 'cancelled', cancelledBy })], true)
        .nativeElement as HTMLElement;
      expect(el.textContent).toContain(label);
      TestBed.resetTestingModule();
    }
  });

  it('met en alerte une commande hors plan, et dit le geste', () => {
    const fixture = render([row({ offPlan: true })], true);
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-off-plan]')?.textContent).toContain('Hors plan');
    expect(el.querySelector('[data-off-plan]')?.textContent).toContain(
      'Reprendre la journée au fournil',
    );
    expect(fixture.componentInstance['rowTone'](row({ offPlan: true }))).toBe('alert');
    expect(fixture.componentInstance['rowTone'](row())).toBeNull();
  });

  /** Lot L6 (plan du jour J) : prise dans la vitrine, la liste le dit. */
  it('marque « Sur stock » une commande prise dans la vitrine, et elle seule', () => {
    const fixture = render(
      [row({ supply: 'shelf' }), row({ id: 'o_2', orderNumber: 'CMD-2' })],
      true,
    );
    const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-shelf]');

    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toContain('Sur stock');
  });

  /** Hugo, 2026-11-04 : la pastille d'une saisie de l'équipe dit d'où elle vient. */
  it.each([
    ['counter', 'Prise au comptoir'],
    ['commercial', 'Prise par l’équipe'],
    [null, "Saisie par l'équipe"],
  ] as const)('une saisie de l’équipe d’origine %s se dit « %s »', (entryOrigin, label) => {
    const el = render([row({ origin: 'back_office', entryOrigin })], true)
      .nativeElement as HTMLElement;

    expect(el.querySelector('.ot-ref fold-badge')?.textContent ?? '').toContain(label);
  });

  /** Lot E6a : le colisage a signalé un manque, la commande attend une décision. */
  it('montre « Manque signalé — décision attendue » à côté de l’avancement', () => {
    const fixture = render([row({ shortfallReportedAt: '2026-10-12T05:00:00.000Z' })], true);
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-shortfall]')?.textContent).toContain(
      'Manque signalé — décision attendue',
    );
  });

  it('ne dit rien du manque sans signalement', () => {
    const el = render([row()], true).nativeElement as HTMLElement;

    expect(el.querySelector('[data-shortfall]')).toBeNull();
  });
});

describe('la colonne Client', () => {
  it('nomme un pro par son enseigne, la raison sociale en petit dessous', () => {
    const el = render(
      [row({ companyDisplayName: 'La Folie Douce', customerLabel: 'SAS Les Tommeuses' })],
      true,
    ).nativeElement as HTMLElement;
    expect(el.querySelector('[data-customer]')?.textContent).toContain('La Folie Douce');
    expect(el.querySelector('[data-legal-name]')?.textContent?.trim()).toBe('SAS Les Tommeuses');
  });

  it('ne répète pas la raison sociale quand il n’a pas d’enseigne', () => {
    const el = render(
      [row({ companyDisplayName: 'SAS Les Tommeuses', customerLabel: 'SAS Les Tommeuses' })],
      true,
    ).nativeElement as HTMLElement;
    expect(el.querySelector('[data-legal-name]')).toBeNull();
  });
});

describe('le visa et les alertes, sur la ligne (plan du visa des commandes)', () => {
  it('porte « Vérifié · Prénom Nom », ou « Vérifié » seul sans auteur connu', () => {
    const named = render(
      [row({ review: { byName: 'Lou Martin', at: '2026-11-20T13:00:00.000Z' } })],
      true,
    ).nativeElement as HTMLElement;
    expect(named.querySelector('[data-reviewed]')?.textContent).toContain('Vérifié · Lou Martin');

    const anonymous = render(
      [row({ review: { byName: null, at: '2026-11-20T13:00:00.000Z' } })],
      true,
    ).nativeElement as HTMLElement;
    expect(anonymous.querySelector('[data-reviewed]')?.textContent?.trim()).toBe('Vérifié');

    const bare = render([row()], true).nativeElement as HTMLElement;
    expect(bare.querySelector('[data-reviewed]')).toBeNull();
  });

  it('dit qu’une commande a été modifiée depuis sa vérification', () => {
    const el = render([row({ revisedSinceReview: true })], true).nativeElement as HTMLElement;
    expect(el.querySelector('[data-revised-since-review]')).not.toBeNull();
  });

  it('compte les alertes qui attendent, et se tait quand toutes sont acquittées', () => {
    const fixture = render([row()], true);
    const alert = {
      id: 'a1',
      kind: 'product.first_order' as const,
      companyId: 'c1',
      orderId: 'o_1',
      orderNumber: 'CMD-1',
      occurredAt: '2026-11-20T13:00:00.000Z',
      findings: [],
      acknowledgedAt: null,
      acknowledgedBy: null,
      acknowledgedByName: null,
    };
    fixture.componentRef.setInput('alerts', new Map([['o_1', [alert, { ...alert, id: 'a2' }]]]));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-pending-alerts]')?.textContent).toContain('2 alertes');

    fixture.componentRef.setInput(
      'alerts',
      new Map([['o_1', [{ ...alert, acknowledgedAt: '2026-11-21T08:00:00.000Z' }]]]),
    );
    fixture.detectChanges();
    expect(el.querySelector('[data-pending-alerts]')).toBeNull();
  });
});
