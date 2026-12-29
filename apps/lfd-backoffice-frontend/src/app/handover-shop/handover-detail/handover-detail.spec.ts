import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { FoldPanelHostService } from 'fold-ng';
import type { HandoverQueueEntryView, OrderHandoverLine, OrderHandoverView } from '@lfd/contracts';
import type {
  CounterIncompleteHandoverView,
  CounterPackingSheetLine,
  CounterPackingSheetView,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterIncompleteHandoverService } from '../../comptoir/counter-incomplete-handover.service';
import { CounterParticularsService } from '../../comptoir/counter-particulars.service';
import { CounterPackingSheetService } from '../../comptoir/counter-packing-sheet.service';
import { HandoverNoShow } from '../handover-no-show/handover-no-show';
import { HandoverQueueService } from '../handover-queue.service';
import { HandoverDetail } from './handover-detail';

/**
 * Ce que ces cas tiennent :
 *
 * - **le rail montre ce qu'il y a dans le sac** — il charge la commande à la
 *   sélection, parce que la file ne porte aucune ligne de marchandise ;
 * - 🔴 **sans sélection il reste là**, et le dit — c'est tout l'objet du rail
 *   permanent : la file ne se réorganise pas sous les doigts au premier clic ;
 * - 🔴 **changer de ligne ne garde pas les articles de la précédente** — la
 *   façon la plus simple de tendre le mauvais sac ;
 * - **une lecture ratée n'emporte pas le bon de commande** : le rail le dit, et
 *   le bon reste atteignable ;
 * - 🔴 **la liste n'a plus de dépliage** : tout ce qu'on tend est à l'écran,
 *   d'un coup — un « + 2 références » demandait un clic pour voir le sac ;
 * - 🔴 **une annulation est annoncée**, pour qu'on puisse l'expliquer à qui se
 *   présente, et le geste de retrait disparaît ;
 * - 🔴 **aucune heure n'est inventée** quand aucune tranche n'a été demandée ;
 * - 🔴 **le scan part du rail mais ne s'y ouvre pas** : il nomme la commande
 *   visée et laisse l'écran ouvrir le panneau ;
 * - 🔴 **le retrait saisi dit qu'il est saisi** — « sans code », parce
 *   qu'une attestation faible et honnête vaut mieux qu'une forte et fausse.
 */

const DAY = '2026-09-10';

function entry(over: Partial<HandoverQueueEntryView> = {}): HandoverQueueEntryView {
  return {
    orderId: 'ord_1',
    reference: 'CMD-1042',
    customerLabel: 'Boulangerie Marin',
    tradeName: null,
    pickupLabel: 'Laboratoire',
    fulfillmentMethod: 'pickup',
    window: { start: '06:00', end: '08:00', source: 'default' },
    totalUnits: 12,
    placedAt: `${DAY}T05:00:00.000Z`,
    state: 'expected',
    handedOverAt: null,
    handedOverVia: null,
    readyAt: null,
    heldForQuality: false,
    clientele: 'pro',
    ...over,
  };
}

function line(over: Partial<OrderHandoverLine> = {}): OrderHandoverLine {
  return {
    sku: 'CROI-NAT',
    productName: 'Croissant nature',
    quantity: 12,
    saleUnit: 'piece',
    ...over,
  };
}

/**
 * **Un seul doublé depuis le 2026-09-11**, et c'est le sujet du changement.
 *
 * 🔴 Le rail lisait sa commande par `AdminOrdersService.byId()`, qui rend
 * l'`OrderView` du CLIENT — prix unitaires, TVA, totaux, trace de négociation.
 * Il la lit maintenant dans la vue du retrait, où aucun montant n'existe. Le
 * doublé de commerce n'a donc plus de raison d'être ici : le rail ne parle plus
 * qu'au service de la file.
 *
 * Le fixture le montre au passage — il n'y a plus un prix à écrire dedans.
 */
class FakeHandovers {
  lines: readonly OrderHandoverLine[] = [line()];
  /** À régler à la caisse de la boutique — `null` : toute autre commande. */
  settleAtShopTill: OrderHandoverView['settleAtShopTill'] = null;
  /** Réglée hors de notre système — `null` : réglée chez nous ou au compte. */
  settledOutside: OrderHandoverView['settledOutside'] = null;
  fails = false;
  readonly remitted: string[] = [];

  byOrderId(orderId: string): Promise<OrderHandoverView> {
    if (this.fails) {
      return Promise.reject(new Error('injoignable'));
    }
    return Promise.resolve({
      orderId,
      orderNumber: 'CMD-1042',
      customerLabel: 'Boulangerie Marin',
      placedAt: `${DAY}T05:00:00.000Z`,
      requestedDeliveryDate: DAY,
      pickupLabel: 'Laboratoire',
      fulfillmentMethod: 'pickup',
      note: '',
      totalUnits: this.lines.reduce((sum, row) => sum + row.quantity, 0),
      lines: this.lines,
      handedOverAt: null,
      handedOverBy: null,
      handedOverByName: null,
      handedOverVia: null,
      blockedReason: null,
      rank: 1,
      reference: 'CMD-1042',
      settleAtShopTill: this.settleAtShopTill,
      settledOutside: this.settledOutside,
    });
  }

  readonly scanned: string[] = [];

  confirmScanned(token: string): Promise<Pick<OrderHandoverView, 'orderNumber'>> {
    this.scanned.push(token);
    return Promise.resolve({ orderNumber: 'CMD-1042' });
  }

  confirmManually(reference: string): Promise<Pick<OrderHandoverView, 'orderNumber'>> {
    this.remitted.push(reference);
    return Promise.resolve({ orderNumber: reference });
  }
}

/** La fiche de colis au comptoir : celle de la commande demandée, ou `null` (pas de fiche). */
class FakePackingSheets {
  readonly asked: string[] = [];

  constructor(private readonly sheets: readonly CounterPackingSheetView[] = []) {}

  sheet(orderId: string): Promise<CounterPackingSheetView | null> {
    this.asked.push(orderId);
    return Promise.resolve(this.sheets.find((one) => one.orderId === orderId) ?? null);
  }
}

function packingLine(
  sku: string,
  overrides: Partial<CounterPackingSheetLine> = {},
): CounterPackingSheetLine {
  return { sku, quantity: 1, packed: false, awaitingProduction: false, allocated: 0, ...overrides };
}

/** La fiche de la commande choisie par défaut (`ord_1`, CMD-1042). */
function sheet(overrides: Partial<CounterPackingSheetView> = {}): CounterPackingSheetView {
  const lines = overrides.lines ?? [packingLine('a'), packingLine('b')];
  return {
    orderId: 'ord_1',
    reference: 'CMD-1042',
    lines,
    lineCount: lines.length,
    packedLines: 0,
    packedPieces: 0,
    packedAt: null,
    ...overrides,
  };
}

/** L'aperçu du départ incomplet (C2) — le rail ne lit que lui. */
class FakeIncomplete {
  view: CounterIncompleteHandoverView = {
    orderId: 'ord_1',
    refusal: null,
    handoverRefusalReason: null,
    lines: [],
  };
  readonly previewed: string[] = [];

  preview(orderId: string): Promise<CounterIncompleteHandoverView> {
    this.previewed.push(orderId);
    return Promise.resolve(this.view);
  }
}

/** L'hôte des panneaux : retient ce qu'on ouvre, et se ferme sur `result`. */
class FakePanels {
  readonly opened: unknown[] = [];
  result: 'partial' | 'remit' | undefined = undefined;

  open(
    _component: unknown,
    options: { data: unknown },
  ): { closed: Promise<'partial' | 'remit' | undefined> } {
    this.opened.push(options.data);
    return { closed: Promise.resolve(this.result) };
  }
}

interface Doubles {
  readonly handovers: FakeHandovers;
  readonly packing?: FakePackingSheets;
  readonly incomplete?: FakeIncomplete;
  readonly panels?: FakePanels;
  /** Les déclarations « le client n'est pas venu » reçues, par commande. */
  readonly noShows?: string[];
}

async function render(
  selected: HandoverQueueEntryView | null,
  doubles: Doubles = { handovers: new FakeHandovers() },
): Promise<ComponentFixture<HandoverDetail>> {
  TestBed.configureTestingModule({
    imports: [HandoverDetail],
    providers: [
      { provide: HandoverQueueService, useValue: doubles.handovers },
      { provide: CounterPackingSheetService, useValue: doubles.packing ?? new FakePackingSheets() },
      {
        provide: CounterIncompleteHandoverService,
        useValue: doubles.incomplete ?? new FakeIncomplete(),
      },
      ...(doubles.panels === undefined
        ? []
        : [{ provide: FoldPanelHostService, useValue: doubles.panels }]),
      {
        provide: CounterParticularsService,
        useValue: {
          declareNoShow: (orderId: string) => {
            doubles.noShows?.push(orderId);
            return Promise.resolve();
          },
        },
      },
      { provide: PermissionsStore, useValue: { can: () => true } },
    ],
  });
  const fixture: ComponentFixture<HandoverDetail> = TestBed.createComponent(HandoverDetail);
  fixture.componentRef.setInput('entry', selected);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<HandoverDetail>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

const buttonSaying = (
  fixture: ComponentFixture<HandoverDetail>,
  label: string,
): HTMLElement | null =>
  [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((button) =>
    (button.textContent ?? '').includes(label),
  ) ?? null;

describe('HandoverDetail', () => {
  it('une commande dont le manque attend le superviseur le dit dans le rail', async () => {
    const fixture = await render(entry({ awaitingShortfallDecision: true }));
    expect(text(fixture)).toContain('Décision du superviseur attendue');
  });

  it('sans manque en attente, pas de badge de décision', async () => {
    const fixture = await render(entry());
    expect(text(fixture)).not.toContain('Décision du superviseur attendue');
  });

  /** Hugo, 2026-09-28 : « déclarée prête » ne disait pas où en était le bac. */
  it('montre le fournil PUIS le colisage, et atténue les gestes tant que le sac n’est pas fini', async () => {
    const packing = new FakePackingSheets([
      sheet({
        lines: [packingLine('a'), packingLine('b', { awaitingProduction: true })],
        packedLines: 1,
      }),
    ]);
    const fixture = await render(entry(), { handovers: new FakeHandovers(), packing });
    const element: HTMLElement = fixture.nativeElement;

    expect(text(fixture)).toContain('Fournil · 1 / 2 produits sortis');
    expect(text(fixture)).toContain('Colisage · 1 / 2 posés dans le bac');
    // Sans phrase (Hugo, 2026-11-03) : les coches de chaque ligne le disent.
    expect(element.querySelector('[data-muted-note]')).toBeNull();
    const remit = element.querySelector<HTMLButtonElement>('[data-action="remit"]');
    expect(remit?.classList).toContain('neutral');
    // Atténué, JAMAIS désactivé : le client est là.
    expect(remit?.disabled).toBe(false);
  });

  /**
   * Régression 2026-11-03 : le rail lisait le poste entier du colisage, sous
   * un droit que le vendeur n'a pas ; il prenait un 403 et ne voyait aucune
   * fiche. Il demande désormais la fiche de SA commande, au comptoir.
   */
  it('🔴 demande la fiche de la commande choisie, par son identifiant', async () => {
    const packing = new FakePackingSheets([sheet({ packedLines: 1 })]);
    const fixture = await render(entry(), { handovers: new FakeHandovers(), packing });

    expect(packing.asked).toEqual(['ord_1']);
    expect(text(fixture)).toContain('Colisage · 1 / 2 posés dans le bac');
  });

  it('rend leur poids aux gestes quand le four et le bac ont fini', async () => {
    const packing = new FakePackingSheets([
      sheet({ packedLines: 2, packedAt: '2026-09-28T03:12:00.000Z' }),
    ]);
    const fixture = await render(entry(), { handovers: new FakeHandovers(), packing });
    const element: HTMLElement = fixture.nativeElement;

    expect(text(fixture)).toContain('Fournil · tout est sorti');
    expect(text(fixture)).toContain('Colisage · sac fermé à 5 h 12');
    expect(element.querySelector('[data-muted-note]')).toBeNull();
    expect(element.querySelector('[data-action="remit"]')?.classList).toContain('solid');
  });

  /** Lot QC5 : le comptoir le lit AVANT de tendre le lecteur. */
  it('🔴 une commande retenue l’annonce en alerte et atténue les gestes, sans les désactiver', async () => {
    const packing = new FakePackingSheets([
      sheet({ packedLines: 2, packedAt: '2026-09-28T03:12:00.000Z' }),
    ]);
    const fixture = await render(entry({ state: 'ready', heldForQuality: true }), {
      handovers: new FakeHandovers(),
      packing,
    });
    const element: HTMLElement = fixture.nativeElement;

    expect(text(fixture)).toContain(
      'Commande en cours de vérification — ne pas remettre avant la levée du contrôle.',
    );
    expect(text(fixture)).not.toContain('prête à remettre');

    expect(element.querySelector('[data-muted-note]')?.textContent).toContain('contrôle qualité');
    const remit = element.querySelector<HTMLButtonElement>('[data-action="remit"]');
    expect(remit?.classList).toContain('neutral');
    expect(remit?.disabled).toBe(false);
  });

  it('sans fiche de colis, le dit et atténue les gestes', async () => {
    const fixture = await render(entry());
    const element: HTMLElement = fixture.nativeElement;

    expect(text(fixture)).toContain('Ni fournil ni colisage à suivre');
    expect(element.querySelector('[data-action="remit"]')?.classList).toContain('neutral');
  });

  it('une commande à régler en boutique dit le TTC à encaisser sur la caisse, sans geste', async () => {
    const handovers = new FakeHandovers();
    handovers.settleAtShopTill = { totalCents: 1_840 };
    const fixture = await render(entry(), { handovers });
    const banner = (fixture.nativeElement as HTMLElement).querySelector('[data-shop-till]');

    expect(banner?.textContent).toContain('encaisser sur la caisse de la boutique');
    expect(banner?.textContent?.replace(/\s/gu, ' ')).toContain('18,40 € TTC');
    expect(banner?.querySelector('button')).toBeNull();
  });

  it('aucune mention de caisse pour une autre commande', async () => {
    const fixture = await render(entry());

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-shop-till]')).toBeNull();
    expect(buttonSaying(fixture, 'Le client n’est pas venu')).toBeNull();
  });

  it('à régler en boutique : « Le client n’est pas venu » déclare, puis la file se relit', async () => {
    const handovers = new FakeHandovers();
    handovers.settleAtShopTill = { totalCents: 1_840 };
    const noShows: string[] = [];
    const fixture = await render(entry(), { handovers, noShows });
    let declared = 0;
    fixture.componentInstance.noShowDeclared.subscribe(() => (declared += 1));

    expect(buttonSaying(fixture, 'Le client n’est pas venu')).not.toBeNull();
    const gesture = fixture.debugElement
      .query(By.directive(HandoverNoShow))
      .injector.get(HandoverNoShow);
    await gesture['declare']();

    expect(noShows).toEqual([entry().orderId]);
    expect(declared).toBe(1);
  });

  it('une commande à régler en boutique déjà retirée n’offre plus le geste', async () => {
    const handovers = new FakeHandovers();
    handovers.settleAtShopTill = { totalCents: 1_840 };
    const fixture = await render(entry({ state: 'handed_over' }), { handovers });

    expect(buttonSaying(fixture, 'Le client n’est pas venu')).toBeNull();
  });

  it('prépayée en boutique : dit « déjà réglé », sans montant, et ouvre le non-retrait', async () => {
    const handovers = new FakeHandovers();
    handovers.settledOutside = { venue: 'shop_till_prepaid' };
    const fixture = await render(entry(), { handovers });
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[data-settled-outside]')?.textContent).toContain(
      'Déjà réglé en boutique',
    );
    expect(element.querySelector('[data-shop-till]')).toBeNull();
    expect(buttonSaying(fixture, 'Le client n’est pas venu')).not.toBeNull();
  });

  it('facturée hors de l’application : rien à encaisser, et pas de « non retirée »', async () => {
    const handovers = new FakeHandovers();
    handovers.settledOutside = { venue: 'billed_outside' };
    const fixture = await render(entry(), { handovers });
    const element: HTMLElement = fixture.nativeElement;

    const note = element.querySelector('[data-settled-outside]')?.textContent ?? '';
    expect(note).toContain('Facturée hors de l’application · rien à encaisser');
    expect(element.querySelector('[data-shop-till]')).toBeNull();
    expect(element.querySelector('[data-handover-no-show]')).toBeNull();
  });

  it('réglée par une application : son nom et sa référence', async () => {
    const handovers = new FakeHandovers();
    handovers.settledOutside = {
      venue: 'third_party_app',
      appName: 'Uber Eats',
      orderReference: 'UE-77',
    };
    const fixture = await render(entry(), { handovers });
    const note = (fixture.nativeElement as HTMLElement).querySelector('[data-settled-outside]');

    expect(note?.textContent).toContain('Réglé par Uber Eats');
    expect(note?.textContent).toContain('réf. UE-77');
    expect(buttonSaying(fixture, 'Le client n’est pas venu')).not.toBeNull();
  });

  it('réglée par une application sans référence : le dit', async () => {
    const handovers = new FakeHandovers();
    handovers.settledOutside = {
      venue: 'third_party_app',
      appName: 'Deliveroo',
      orderReference: null,
    };
    const fixture = await render(entry(), { handovers });

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-settled-outside]')?.textContent,
    ).toContain('référence non notée');
  });

  it('à régler en boutique : aucune phrase « déjà réglé »', async () => {
    const handovers = new FakeHandovers();
    handovers.settleAtShopTill = { totalCents: 1_840 };
    handovers.settledOutside = { venue: 'shop_till' };
    const fixture = await render(entry(), { handovers });

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-settled-outside]'),
    ).toBeNull();
  });

  it('montre ce qu’il y a dans le sac', async () => {
    const fixture = await render(entry());

    expect(text(fixture)).toContain('Croissant nature');
    // La référence produit est retirée (Hugo, 2026-11-03).
    expect(text(fixture)).not.toContain('CROI-NAT');
    expect(text(fixture)).toContain('Boulangerie Marin');
    expect(text(fixture)).toContain('CMD-1042');
  });

  it('🔴 sans sélection, le rail est là et le dit', async () => {
    const fixture = await render(null);

    expect(text(fixture)).toContain('Aucune commande choisie');
    // Et surtout : rien d'un sac précédent.
    expect(text(fixture)).not.toContain('Croissant nature');
  });

  it('🔴 changer de ligne n’emporte pas les articles de la précédente', async () => {
    const handovers = new FakeHandovers();
    const fixture = await render(entry(), { handovers });
    expect(text(fixture)).toContain('Croissant nature');

    handovers.lines = [line({ sku: 'PAIN-COMP', productName: 'Pain complet' })];
    fixture.componentRef.setInput('entry', entry({ orderId: 'ord_2', reference: 'CMD-1043' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Pain complet');
    expect(text(fixture)).not.toContain('Croissant nature');
  });

  it('🔴 l’enseigne passe DEVANT la raison sociale, et les deux sont là', async () => {
    const fixture = await render(entry({ tradeName: 'La Folie Douce' }));

    expect(text(fixture)).toContain('La Folie Douce');
    expect(text(fixture)).toContain('Boulangerie Marin');
  });

  it('🔴 sans enseigne, le nom n’est écrit QU’UNE fois', async () => {
    // Régression de conception : deux noms identiques l'un sous l'autre se
    // lisent comme deux clients homonymes le temps d'un regard. Le serveur rend
    // `null` quand l'enseigne ne dirait rien de plus — l'écran ne recompose pas
    // la règle, il compte sur elle.
    const fixture = await render(entry());

    const shown = text(fixture).split('Boulangerie Marin').length - 1;
    expect(shown).toBe(1);
  });

  it('🔴 sans tranche demandée, ne montre AUCUNE heure', async () => {
    const fixture = await render(entry({ window: null }));

    expect(text(fixture)).toContain('aucune tranche demandée');
    expect(text(fixture)).not.toContain('h\u00a000');
  });

  it('🔴 une annulation est annoncée, et rien ne peut être remis', async () => {
    const fixture = await render(entry({ state: 'cancelled' }));

    expect(text(fixture)).toContain('Cette commande est annulée');
    expect(buttonSaying(fixture, 'Remettre')).toBeNull();
  });

  it('🔴 une commande déjà retirée ne se remet pas une seconde fois', async () => {
    const fixture = await render(
      entry({ state: 'handed_over', handedOverAt: `${DAY}T06:41:00.000Z`, handedOverVia: 'scan' }),
    );

    expect(text(fixture)).toContain('Le sac est parti');
    expect(buttonSaying(fixture, 'Remettre')).toBeNull();
  });

  /**
   * Le scan ne vit que dans la barre de la file (Hugo, 2026-11-03) : le bouton
   * du rail, remis le 2026-10-25, faisait le même appel qu'elle.
   */
  it('🔴 le rail n’offre aucun scan : la remise seule, et sa mention de preuve', async () => {
    const fixture = await render(entry());
    const element: HTMLElement = fixture.nativeElement;

    expect(buttonSaying(fixture, 'Scanner le QR code du client')).toBeNull();
    expect(element.querySelector('[data-action="scan"]')).toBeNull();
    expect(element.querySelector('[data-action="remit"]')).not.toBeNull();
    expect(element.querySelector('[data-proof="manual"]')).not.toBeNull();
  });

  it('🔴 sans QR scanné, UN seul geste, qui annonce « sans code » et part sur le numéro', async () => {
    const handovers = new FakeHandovers();
    const fixture = await render(entry(), { handovers });

    expect(text(fixture)).toContain('QR non scanné : la remise sera enregistrée sans code.');
    expect(buttonSaying(fixture, 'sans code')).toBeNull();
    const remit = buttonSaying(fixture, 'Remettre la commande');
    expect(remit).not.toBeNull();
    remit?.click();
    await fixture.whenStable();

    expect(handovers.remitted).toEqual(['CMD-1042']);
  });

  it('🔴 toute la liste est à l’écran, sans dépliage à cliquer', async () => {
    // Régression : la liste se repliait au-delà de cinq lignes derrière un
    // « + N références ». Un clic pour voir ce qu'on est en train de tendre est
    // un clic de trop, et il repoussait le retrait à chaque ouverture.
    const handovers = new FakeHandovers();
    handovers.lines = [
      line({ sku: 'A', productName: 'Un' }),
      line({ sku: 'B', productName: 'Deux' }),
      line({ sku: 'C', productName: 'Trois' }),
      line({ sku: 'D', productName: 'Quatre' }),
      line({ sku: 'E', productName: 'Cinq' }),
      line({ sku: 'F', productName: 'Six' }),
    ];

    const fixture = await render(entry(), { handovers });

    expect(text(fixture)).toContain('Six');
    expect(text(fixture)).not.toContain('référence');
  });

  it('une lecture ratée le dit et laisse le bon accessible', async () => {
    const handovers = new FakeHandovers();
    handovers.fails = true;

    const fixture = await render(entry(), { handovers });

    expect(text(fixture)).toContain('Contenu illisible');
    expect(buttonSaying(fixture, 'Bon de commande')).not.toBeNull();
  });

  it('🔴 le rail ne parle QU’AU service de la file', async () => {
    // Régression de conception (2026-09-11) : il lisait sa commande par
    // `AdminOrdersService.byId()`, donc l'`OrderView` du CLIENT — prix, TVA,
    // totaux, trace de négociation — sur un poste de comptoir. Ce cas tient la
    // frontière par l'INJECTION : `render` ne fournit pas le service de
    // commerce, donc un rail qui recommencerait à le demander échouerait ici
    // au lieu de repartir chercher des montants en silence.
    const fixture = await render(entry());

    expect(text(fixture)).toContain('Croissant nature');
    expect(buttonSaying(fixture, 'Bon de commande')).not.toBeNull();
  });

  /** En une ligne (Hugo, 2026-11-03) : la liste bloquait le défilement du sac. */
  it('🔴 une commande incomplète est annoncée AVANT le sac, en une ligne', async () => {
    const fixture = await render(
      entry({
        abandonedRemainder: [
          { sku: 'CROI-NAT', productName: 'Croissant nature', quantity: 2, saleUnit: 'piece' },
        ],
      }),
    );

    expect(text(fixture)).toContain('Commande incomplète');
    expect(text(fixture)).toContain('2 pièces non données sur 1 produit');
    // Il informe ; prévenir le client est une décision du commerce (E6d).
    expect(text(fixture)).not.toMatch(/prévenez|dites-le/i);
  });

  it('sans reste abandonné, rien n’est annoncé', async () => {
    const fixture = await render(entry());

    expect(text(fixture)).not.toContain('Commande incomplète');
  });

  it('🔴 ouverte par le code, la fiche remet AVEC le jeton lu — pas sans code', async () => {
    const handovers = new FakeHandovers();
    const fixture = await render(entry(), { handovers });
    fixture.componentRef.setInput('proof', { orderId: 'ord_1', token: 'tok_1', notice: null });
    fixture.detectChanges();

    expect(text(fixture)).toContain('QR code lu');
    expect(text(fixture)).not.toContain('QR non scanné');
    expect(buttonSaying(fixture, 'Scanner le QR code du client')).toBeNull();
    buttonSaying(fixture, 'Remettre la commande')?.click();
    await fixture.whenStable();

    expect(handovers.scanned).toEqual(['tok_1']);
    expect(handovers.remitted).toEqual([]);
  });

  it('🔴 une preuve d’une AUTRE commande ne s’applique pas à celle-ci', async () => {
    const handovers = new FakeHandovers();
    const fixture = await render(entry(), { handovers });
    fixture.componentRef.setInput('proof', { orderId: 'ord_9', token: 'tok_9', notice: null });
    fixture.detectChanges();

    expect(text(fixture)).toContain('QR non scanné');
    buttonSaying(fixture, 'Remettre la commande')?.click();
    await fixture.whenStable();
    expect(handovers.remitted).toEqual(['CMD-1042']);
    expect(handovers.scanned).toEqual([]);
  });

  it('l’avertissement du scan se lit au-dessus du geste, sans le barrer', async () => {
    const fixture = await render(entry());
    fixture.componentRef.setInput('proof', {
      orderId: 'ord_1',
      token: 'tok_1',
      notice: 'Ce code désigne CMD-1042, pas CMD-7.',
    });
    fixture.detectChanges();

    expect(text(fixture)).toContain('Ce code désigne CMD-1042, pas CMD-7.');
    expect(buttonSaying(fixture, 'Remettre la commande')).not.toBeNull();
  });

  /** Les deux bons chiffrés sous la date (Hugo, 2026-11-03, option A). */
  it('🔴 les deux bons se lisent près de l’identité ; le BL est grisé tant que rien n’est remis', async () => {
    const fixture = await render(entry());

    const order = buttonSaying(fixture, 'Bon de commande');
    const delivery = buttonSaying(fixture, 'Bon de livraison');
    expect(order?.closest('.hd-identity')).not.toBeNull();
    expect(order?.closest('.hd-actions')).toBeNull();
    expect(order?.hasAttribute('disabled')).toBe(false);
    expect(delivery?.hasAttribute('disabled')).toBe(true);
  });

  it('une commande remise ouvre son bon de livraison', async () => {
    const fixture = await render(
      entry({ state: 'handed_over', handedOverAt: `${DAY}T06:41:00.000Z`, handedOverVia: 'scan' }),
    );

    expect(buttonSaying(fixture, 'Bon de livraison')?.hasAttribute('disabled')).toBe(false);
  });

  /** Hugo, 2026-11-03 : un particulier n'a pas de BL, seulement son bon de commande. */
  it('🔴 une commande de particulier n’offre que le bon de commande', async () => {
    const fixture = await render(
      entry({
        clientele: 'public',
        state: 'handed_over',
        handedOverAt: `${DAY}T06:41:00.000Z`,
        handedOverVia: 'scan',
      }),
    );

    expect(buttonSaying(fixture, 'Bon de commande')).not.toBeNull();
    expect(buttonSaying(fixture, 'Bon de livraison')).toBeNull();
  });
});

describe('HandoverDetail — « Remettre la commande »', () => {
  it('remet la commande par son numéro', async () => {
    const handovers = new FakeHandovers();
    const fixture = await render(entry(), { handovers });

    buttonSaying(fixture, 'Remettre la commande')?.click();
    await fixture.whenStable();

    expect(handovers.remitted).toEqual(['CMD-1042']);
  });

  describe('procédure commande incomplète (C2)', () => {
    const unfinished = (): FakePackingSheets => new FakePackingSheets([sheet({ packedLines: 1 })]);

    it('sac pas fini : le bouton dit « Procédure commande incomplète »', async () => {
      const fixture = await render(entry(), {
        handovers: new FakeHandovers(),
        packing: unfinished(),
      });
      expect(buttonSaying(fixture, 'Procédure commande incomplète')).not.toBeNull();
      expect(buttonSaying(fixture, 'Remettre la commande')).toBeNull();
    });

    it('sac fini : « Remettre la commande », et la remise part sans aperçu ni dialogue', async () => {
      const handovers = new FakeHandovers();
      const incomplete = new FakeIncomplete();
      const panels = new FakePanels();
      const fixture = await render(entry(), {
        handovers,
        incomplete,
        panels,
        packing: new FakePackingSheets([
          sheet({ packedLines: 2, packedAt: '2026-09-28T03:12:00.000Z' }),
        ]),
      });
      expect(buttonSaying(fixture, 'Procédure commande incomplète')).toBeNull();
      buttonSaying(fixture, 'Remettre la commande')?.click();
      await fixture.whenStable();
      expect(handovers.remitted).toEqual(['CMD-1042']);
      expect(incomplete.previewed).toEqual([]);
      expect(panels.opened).toEqual([]);
    });

    it('tout est réparti (`nothing_short`) : remise ordinaire, sans dialogue', async () => {
      const handovers = new FakeHandovers();
      const incomplete = new FakeIncomplete();
      incomplete.view = { ...incomplete.view, refusal: 'nothing_short' };
      const panels = new FakePanels();
      const fixture = await render(entry(), {
        handovers,
        incomplete,
        panels,
        packing: unfinished(),
      });
      let remitted = 0;
      fixture.componentInstance.remitted.subscribe(() => (remitted += 1));
      buttonSaying(fixture, 'Procédure commande incomplète')?.click();
      await fixture.whenStable();
      expect(incomplete.previewed).toEqual(['ord_1']);
      expect(panels.opened).toEqual([]);
      expect(handovers.remitted).toEqual(['CMD-1042']);
      expect(remitted).toBe(1);
    });

    it('un manque : le dialogue s’ouvre sur l’aperçu, et sa remise relit la file', async () => {
      const handovers = new FakeHandovers();
      const incomplete = new FakeIncomplete();
      const panels = new FakePanels();
      panels.result = 'partial';
      const fixture = await render(entry(), {
        handovers,
        incomplete,
        panels,
        packing: unfinished(),
      });
      let remitted = 0;
      fixture.componentInstance.remitted.subscribe(() => (remitted += 1));
      buttonSaying(fixture, 'Procédure commande incomplète')?.click();
      await fixture.whenStable();
      expect(panels.opened).toEqual([
        { orderId: 'ord_1', reference: 'CMD-1042', view: incomplete.view, token: null },
      ]);
      // Le rail ne remet rien lui-même : c'est le dialogue qui a remis.
      expect(handovers.remitted).toEqual([]);
      expect(remitted).toBe(1);
    });

    it('ouverte par le code : le dialogue reçoit le jeton lu', async () => {
      const panels = new FakePanels();
      const fixture = await render(entry(), {
        handovers: new FakeHandovers(),
        panels,
        packing: unfinished(),
      });
      fixture.componentRef.setInput('proof', { orderId: 'ord_1', token: 'tok_1', notice: null });
      fixture.detectChanges();
      buttonSaying(fixture, 'Procédure commande incomplète')?.click();
      await fixture.whenStable();
      expect(panels.opened).toEqual([expect.objectContaining({ token: 'tok_1' })]);
    });

    it('manque déjà tranché (`remit`) : le rail fait la remise ordinaire, avec la preuve', async () => {
      const handovers = new FakeHandovers();
      const panels = new FakePanels();
      panels.result = 'remit';
      const fixture = await render(entry(), { handovers, panels, packing: unfinished() });
      fixture.componentRef.setInput('proof', { orderId: 'ord_1', token: 'tok_1', notice: null });
      fixture.detectChanges();
      let remitted = 0;
      fixture.componentInstance.remitted.subscribe(() => (remitted += 1));
      buttonSaying(fixture, 'Procédure commande incomplète')?.click();
      await fixture.whenStable();
      expect(handovers.scanned).toEqual(['tok_1']);
      expect(remitted).toBe(1);
    });

    it('manque déjà tranché sans scan : remise ordinaire sur le numéro', async () => {
      const handovers = new FakeHandovers();
      const panels = new FakePanels();
      panels.result = 'remit';
      const fixture = await render(entry(), { handovers, panels, packing: unfinished() });
      buttonSaying(fixture, 'Procédure commande incomplète')?.click();
      await fixture.whenStable();
      expect(handovers.remitted).toEqual(['CMD-1042']);
      expect(handovers.scanned).toEqual([]);
    });

    it('dialogue refermé sans geste : rien n’est annoncé', async () => {
      const panels = new FakePanels();
      const fixture = await render(entry(), {
        handovers: new FakeHandovers(),
        panels,
        packing: unfinished(),
      });
      let remitted = 0;
      fixture.componentInstance.remitted.subscribe(() => (remitted += 1));
      buttonSaying(fixture, 'Procédure commande incomplète')?.click();
      await fixture.whenStable();
      expect(panels.opened.length).toBe(1);
      expect(remitted).toBe(0);
    });
  });
});
