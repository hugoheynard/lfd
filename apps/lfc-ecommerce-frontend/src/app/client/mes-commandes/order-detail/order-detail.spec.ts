import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { FR } from '../../copy/fr';
import { OrderCancellationGateway } from '../../order-cancellation/order-cancellation.gateway';
import { OrderRevisionGateway } from '../../order-revision/order-revision.gateway';
import { ROWS } from '../order-rows.fixture';
import { OrderDetail } from './order-detail';

/** Laisse passer les lectures d'ouverture du tiroir. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('OrderDetail', () => {
  let fixture: ComponentFixture<OrderDetail>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  /** Ce que `GET /orders/:id` rend à l'ouverture ; `null` : lecture échouée. */
  let opened: { readonly receiptAvailable?: boolean } | null = null;

  /** Le tiroir rouvert sur un détail qui porte (ou non) `receiptAvailable`. */
  const reopen = async (detail: { readonly receiptAvailable?: boolean } | null): Promise<void> => {
    opened = detail;
    fixture = TestBed.createComponent(OrderDetail);
    fixture.componentRef.setInput('order', ROWS[0]);
    fixture.detectChanges();
    await settled();
    fixture.detectChanges();
  };
  const receipt = (): HTMLButtonElement | null =>
    el().querySelector<HTMLButtonElement>('button[data-receipt]');
  const stars = (): HTMLButtonElement[] => Array.from(el().querySelectorAll('button.star'));

  beforeEach(() => {
    opened = null;
    TestBed.configureTestingModule({
      imports: [OrderDetail],
      providers: [
        provideRouter([]),
        // L'annulation se relit au serveur : ses cas ont leur propre spec.
        {
          provide: OrderCancellationGateway,
          useValue: { cancellability: () => Promise.resolve(null) },
        },
        // La modification aussi (plan de modification, §6).
        {
          provide: OrderRevisionGateway,
          useValue: {
            order: () =>
              Promise.resolve(
                opened === null
                  ? null
                  : {
                      revisability: { revisable: false, code: 'fulfilled', until: null },
                      paymentStatus: 'paid',
                      ...opened,
                    },
              ),
            changeRequest: () => Promise.resolve(null),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(OrderDetail);
    fixture.componentRef.setInput('order', ROWS[0]);
    fixture.detectChanges();
  });

  it('un pro garde son tiroir : aucun ticket, et les faits de toujours', () => {
    // Figé : le tiroir d'une commande sans ticket ne change pas (plan du centime, C3).
    expect(el().querySelector('[data-ticket]')).toBeNull();
    expect(el().textContent).not.toContain(FR.orders.ticketHead);
    expect(el().textContent).toContain(FR.orders.detailHead);
  });

  it('une commande de particulier en TTC montre son ticket : lignes, total, taux', () => {
    fixture.componentRef.setInput('order', {
      ...ROWS[0],
      voucherDiscountCents: 474,
      ticket: {
        lines: [{ name: 'Banana bread', quantity: 1, unitTtcCents: 2_100, lineTtcCents: 2_100 }],
        articlesCents: 2_100,
        discountCents: 0,
        voucherCents: 500,
        deliveryFeeCents: 0,
        totalCents: 1_600,
        byRate: [{ rate: 5.5, htCents: 1_516, vatCents: 84, ttcCents: 1_600 }],
      },
    });
    fixture.detectChanges();

    const ticket = el().querySelector('[data-ticket]')?.textContent ?? '';
    expect(ticket).toContain('Banana bread');
    expect(ticket).toContain('21,00');
    expect(ticket).toContain('−5,00');
    expect(ticket).toContain('16,00');
    expect(ticket).toContain('15,16');
    expect(ticket).toContain('0,84');
    // Le bon HT n'est plus dit à côté : le ticket le dit TTC.
    expect(el().textContent).not.toContain(FR.cart.voucherHtLine);
  });

  it('dit OÙ le règlement tombe, pas seulement son état', () => {
    // C'est le lien explicite avec le relevé.
    expect(el().textContent).toContain(FR.orders.payAccountNote);
  });

  it('une commande facturée à part le dit, au lieu de la facture du mois', () => {
    fixture.componentRef.setInput('order', {
      ...ROWS[0],
      separateInvoice: { orderNumber: 'CMD-0007' },
    });
    fixture.detectChanges();
    expect(el().textContent).toContain('Au compte · sur sa propre facture, avec la TVA et le TTC');
    expect(el().textContent).not.toContain(FR.orders.payAccountNote);
  });

  it('son complément nomme la commande dont la facture le porte', () => {
    fixture.componentRef.setInput('order', {
      ...ROWS[0],
      separateInvoice: { orderNumber: 'CMD-0003' },
    });
    fixture.detectChanges();
    expect(el().textContent).toContain(
      'sur la facture de la commande CMD-0003, avec la TVA et le TTC',
    );
    expect(el().textContent).not.toContain(FR.orders.payAccountNote);
  });

  it('ne parle de remboursement que lorsqu’il y en a un', () => {
    expect(el().querySelector('[data-refund]')).toBeNull();

    fixture.componentRef.setInput('order', ROWS[1]);
    fixture.detectChanges();
    expect(el().querySelector('[data-refund]')?.textContent).toContain('Remboursée en partie');
    expect(el().querySelector('[data-refund]')?.textContent).toContain('12,50');

    fixture.componentRef.setInput('order', { ...ROWS[0], refund: { kind: 'full' } });
    fixture.detectChanges();
    expect(el().querySelector('[data-refund]')?.textContent?.trim()).toBe(FR.orders.refundedFull);
  });

  it('rappelle le bon de commande d’un organisme public quand il y en a un', () => {
    expect(el().querySelector('[data-commitment]')).toBeNull();

    fixture.componentRef.setInput('order', {
      ...ROWS[0],
      budgetCommitment: { number: '1300012345', serviceCode: 'SRV-01' },
    });
    fixture.detectChanges();
    const fact = el().querySelector('[data-commitment]')?.textContent ?? '';
    expect(fact).toContain(FR.orders.detailCommitment);
    expect(fact).toContain('engagement n° 1300012345 · service SRV-01');
  });

  it('n’annonce l’origine que lorsqu’il y en a une', () => {
    expect(el().textContent).not.toContain(FR.orders.detailOrigin);

    fixture.componentRef.setInput('order', ROWS[1]);
    fixture.detectChanges();
    expect(el().textContent).toContain(FR.orders.detailOrigin);
  });

  /** Régression : le détail affichait la valeur brute « phone » (2026-11-04). */
  it('dit l’origine par son libellé, jamais par sa valeur brute', () => {
    fixture.componentRef.setInput('order', { ...ROWS[1], origin: 'phone' });
    fixture.detectChanges();
    expect(el().textContent).toContain(FR.orders.originPhone);
    expect(el().textContent).not.toMatch(/\bphone\b/u);
  });

  it('dit « À régler » et offre « Régler » vers la page de règlement de la MÊME commande', () => {
    const settle = (): HTMLAnchorElement | null => el().querySelector('a[foldButton]');
    expect(settle()).toBeNull();

    fixture.componentRef.setInput('order', { ...ROWS[0], payment: 'due' });
    fixture.detectChanges();
    expect(el().textContent).toContain(FR.orders.payDue);
    expect(settle()?.getAttribute('href')).toBe(`/reglement/${ROWS[0]?.id ?? ''}`);

    fixture.componentRef.setInput('order', { ...ROWS[0], payment: 'refused' });
    fixture.detectChanges();
    expect(el().textContent).toContain(FR.orders.payRefused);
    expect(settle()?.textContent?.trim()).toBe(FR.orders.settle);
  });

  it('offre les trois poids du système, jamais trois fois le même', () => {
    // Commande remise : les deux documents (bon de commande, bon de livraison
    // — plan E5a) partagent le poids plein de « ce qu'on vient chercher ».
    const buttons = Array.from(el().querySelectorAll('button[foldButton]'));
    expect(buttons.map((b) => b.getAttribute('emphasis'))).toEqual([null, null, 'soft', 'outline']);
    expect(buttons.at(-1)?.getAttribute('intent')).toBe('danger');
  });

  it('ne DÉCIDE pas de la note : il la reçoit et la remonte', () => {
    // Elle vit dans la table, qui survit à la fermeture du tiroir — un
    // composant détruit à chaque repli emporterait l'étoile qu'on vient de
    // donner.
    const given: number[] = [];
    fixture.componentInstance.rated.subscribe((value) => given.push(value));
    stars()[3]?.click();
    expect(given).toEqual([4]);
    // Rien n'a bougé à l'écran : c'est le parent qui rendra la note.
    expect(el().querySelector('.rate-label')?.textContent).toContain(FR.orders.rateIdle);

    fixture.componentRef.setInput('rate', 4);
    fixture.detectChanges();
    expect(el().querySelector('.rate-label')?.textContent).toContain(FR.orders.rateHigh);
  });

  it('ne propose pas de noter une commande qui n’a pas été reçue', () => {
    // Hugo, 2026-10-28 : les étoiles s'offraient sur une commande à venir.
    fixture.componentRef.setInput('order', { ...ROWS[0], status: 'ready' });
    fixture.detectChanges();

    expect(stars()).toHaveLength(0);
    expect(el().querySelector('.rate')).toBeNull();
  });

  it('remonte la demande de confirmation de commande — le bouton ne faisait RIEN', () => {
    // 🔴 Régression du 2026-09-07 : ce bouton portait `icon="download"` et aucun
    // `(click)`. Un attribut manquant sur un bouton ne lève rien, ne casse aucun
    // typecheck et ne rougit dans aucun test — il ne se voit qu'en cliquant.
    // C'est la même famille de trou que `qrAsked`, émis et écouté par personne.
    let asked = 0;
    fixture.componentInstance.purchaseOrderRequested.subscribe(() => (asked += 1));

    el().querySelector<HTMLButtonElement>('button[icon="download"]')?.click();

    expect(asked).toBe(1);
  });

  it('remonte la demande de bon de livraison sur une commande remise (plan E5a)', () => {
    let asked = 0;
    fixture.componentInstance.deliveryNoteRequested.subscribe(() => (asked += 1));

    el().querySelector<HTMLButtonElement>('button[data-delivery-note]')?.click();

    expect(asked).toBe(1);
  });

  it.each(['received', 'bakery', 'ready', 'route', 'cancelled'] as const)(
    'ne propose pas le bon de livraison sur une commande %s : rien n’a été remis',
    (status) => {
      fixture.componentRef.setInput('order', { ...ROWS[0]!, status });
      fixture.detectChanges();
      expect(el().querySelector('button[data-delivery-note]')).toBeNull();
    },
  );

  it('offre « Télécharger le reçu » après la confirmation, et remonte la demande', async () => {
    await reopen({ receiptAvailable: true });
    let asked = 0;
    fixture.componentInstance.receiptRequested.subscribe(() => (asked += 1));

    expect(receipt()?.textContent?.trim()).toBe('Télécharger le reçu');
    expect(receipt()?.previousElementSibling?.textContent?.trim()).toBe(FR.orders.purchaseOrder);
    receipt()?.click();
    expect(asked).toBe(1);
  });

  it.each([
    ['faux', { receiptAvailable: false }],
    ['absent', {}],
    ['illisible', null],
  ])('ne montre aucun reçu quand `receiptAvailable` est %s', async (_case, detail) => {
    await reopen(detail);
    expect(receipt()).toBeNull();
    expect(el().textContent).not.toContain(FR.orders.receipt);
  });

  it('remonte le signalement sans choisir la surface qui l’accueille', () => {
    let raised = 0;
    fixture.componentInstance.problemRaised.subscribe(() => (raised += 1));
    el().querySelector<HTMLButtonElement>('button[intent="danger"]')?.click();
    expect(raised).toBe(1);
  });

  /** Plan « demandes clients », §6.6 : rien à signaler avant le retrait ou la livraison. */
  it.each(['received', 'bakery', 'ready', 'route', 'cancelled'] as const)(
    'ne propose pas « Signaler un problème » sur une commande %s',
    (status) => {
      fixture.componentRef.setInput('order', { ...ROWS[0]!, status });
      fixture.detectChanges();
      expect(el().querySelector('button[intent="danger"]')).toBeNull();
    },
  );

  it('le propose sur une commande livrée', () => {
    fixture.componentRef.setInput('order', { ...ROWS[0]!, status: 'delivered' });
    fixture.detectChanges();
    expect(el().querySelector('button[intent="danger"]')).not.toBeNull();
  });

  /** Plan E7 reliquat, L5c : une partie est arrivée, elle peut avoir un problème. */
  it.each(['partlyDone', 'partlyDelivered'] as const)(
    'le propose sur une commande %s, dont un reste suit',
    (status) => {
      fixture.componentRef.setInput('order', { ...ROWS[0]!, status });
      fixture.detectChanges();
      expect(el().querySelector('button[intent="danger"]')).not.toBeNull();
    },
  );

  /** Plan des points, E2.3 : la part HT du bon, seulement quand il y en a une. */
  it('montre la ligne « Bon de fidélité (HT) » seulement quand un bon a été imputé', () => {
    expect(el().textContent).not.toContain(FR.cart.voucherHtLine);

    fixture.componentRef.setInput('order', ROWS[1]);
    fixture.detectChanges();
    expect(el().textContent).toContain(FR.cart.voucherHtLine);
  });

  /** Plan remise retrait par clientèle, lot C : l'assiette et les articles hors remise. */
  it('dit l’assiette de la remise de retrait et ce qu’elle ne couvrait pas', () => {
    expect(el().querySelector('[data-pickup-discount]')).toBeNull();

    fixture.componentRef.setInput('order', {
      ...ROWS[0]!,
      pickupDiscount: {
        adjustment: { mode: 'percent', bp: 1000 },
        discountCents: 50,
        eligibleCents: 528,
        eligiblePretax: false,
        excludedNames: ['Tasse', 'Torchon'],
      },
    });
    fixture.detectChanges();
    const text = (selector: string): string =>
      el().querySelector(selector)?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';
    expect(text('[data-pickup-discount] dd')).toBe('−10 % sur 5,28 € TTC éligibles');
    expect(text('[data-pickup-excluded] dd')).toBe('Tasse, Torchon');
  });
  /**
   * Régression : deux remises cumulées s'affichaient en « −{somme} sur {base}
   * éligibles », une base qui n'était celle d'aucune remise (M7, 2026-10-31).
   */
  it('dit une ligne par remise, sans assiette, quand la commande en cumule plusieurs', () => {
    fixture.componentRef.setInput('order', {
      ...ROWS[0]!,
      discountLines: [
        { label: { fr: 'Inscrits', en: 'Members', it: 'Iscritti' }, cents: 50 },
        { cents: 30 },
      ],
    });
    fixture.detectChanges();
    expect(el().querySelector('[data-pickup-discount]')).toBeNull();
    const lines = Array.from(el().querySelectorAll('[data-discount-line]')).map((line) =>
      [
        line.querySelector('dt')?.textContent?.trim(),
        line.querySelector('dd')?.textContent?.trim(),
      ].join(' '),
    );
    expect(lines).toEqual(['Inscrits −0,50 €', `${FR.orders.detailPickupDiscount} −0,30 €`]);
    expect(el().textContent).not.toContain('éligibles');
  });

  it('une commande interne ne montre aucun montant : ni remise, ni bon, ni ticket', () => {
    fixture.componentRef.setInput('order', {
      ...ROWS[0]!,
      payment: 'in_house',
      voucherDiscountCents: 474,
      discountLines: [{ cents: 30 }],
      ticket: {
        lines: [{ name: 'Banana bread', quantity: 1, unitTtcCents: 2_100, lineTtcCents: 2_100 }],
        articlesCents: 2_100,
        discountCents: 0,
        voucherCents: 0,
        deliveryFeeCents: 0,
        totalCents: 2_100,
        byRate: [{ rate: 5.5, htCents: 1_991, vatCents: 109, ttcCents: 2_100 }],
      },
    });
    fixture.detectChanges();
    expect(el().querySelector('[data-ticket]')).toBeNull();
    expect(el().querySelector('[data-discount-line]')).toBeNull();
    expect(el().textContent).not.toContain(FR.cart.voucherHtLine);
    expect(el().textContent).not.toContain('€');
    expect(el().textContent).toContain(FR.orders.payInHouse);
  });
});
