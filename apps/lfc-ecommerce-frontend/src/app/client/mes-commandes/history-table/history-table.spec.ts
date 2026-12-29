import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FR } from '../../copy/fr';
import type { HistoryOrder } from '../order-rows';
import { ROWS } from '../order-rows.fixture';
import { HistoryTable } from './history-table';

describe('HistoryTable', () => {
  let fixture: ComponentFixture<HistoryTable>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  // Le châssis appartient au système : on vise SES sélecteurs, pas les nôtres.
  const toggles = (): HTMLButtonElement[] =>
    Array.from(el().querySelectorAll('button.folddt-expand'));
  const drawers = (): HTMLElement[] => Array.from(el().querySelectorAll('.folddt-detail'));
  const stars = (): HTMLButtonElement[] => Array.from(el().querySelectorAll('button.star'));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HistoryTable] });
    fixture = TestBed.createComponent(HistoryTable);
    fixture.componentRef.setInput('orders', ROWS);
    fixture.detectChanges();
  });

  /** Régression : l'étiquette disait « Réglée · CB » d'une carte jamais payée (2026-10-09). */
  it('étiquette le VRAI règlement : réglée, à régler, refusée', () => {
    const base = ROWS[0] as HistoryOrder;
    fixture.componentRef.setInput('orders', [
      { ...base, reference: 'CMD-P', payment: 'card' },
      { ...base, reference: 'CMD-D', payment: 'due' },
      { ...base, reference: 'CMD-R', payment: 'refused' },
    ]);
    fixture.detectChanges();

    const tags = Array.from(el().querySelectorAll('.tag[data-payment]')).map((tag) =>
      tag.textContent?.trim(),
    );
    expect(tags).toEqual([FR.orders.payCard, FR.orders.payDue, FR.orders.payRefused]);
  });

  it('donne une ligne par commande, et n’en déplie aucune au départ', () => {
    expect(toggles().length).toBe(ROWS.length);
    expect(drawers().length).toBe(0);
  });

  /** Le lien du courriel (`/mes-commandes/:orderId`) ouvre SA commande (2026-10-13). */
  it('ouvre d’office le tiroir de la commande du lien, et seulement elle', () => {
    const target = ROWS[1] as HistoryOrder;
    fixture.componentRef.setInput('openOrderId', target.id);
    fixture.detectChanges();

    expect(drawers().length).toBe(1);
    expect(toggles()[1]?.getAttribute('aria-expanded')).toBe('true');
  });

  it('n’ouvre rien pour une commande que la liste ne connaît pas', () => {
    fixture.componentRef.setInput('openOrderId', 'ord_inconnue');
    fixture.detectChanges();

    expect(drawers().length).toBe(0);
  });

  /**
   * 🔴 La colonne « Passée par » nommait une personne que la commande ne désigne
   * pas : `CustomerOrderView` porte l'auteur STAFF d'une saisie, jamais l'acheteur.
   */
  it('ne prétend plus dire QUI a commandé', () => {
    expect(el().querySelector('fold-avatar-detail')).toBeNull();
    expect(el().textContent).not.toContain(FR.orders.colMode + 'Passée par');
  });

  it('dit que la MAISON a pris la commande, pas qu’un téléphone a sonné', () => {
    // C'est la seule ligne que le client n'a pas saisie lui-même : la taire
    // ferait croire à une commande oubliée.
    const house = el().querySelector('.origin--house');
    expect(house?.textContent?.trim()).toBe(FR.orders.originPhone);
  });

  it('le total est une colonne de NOMBRES, pas un gabarit', () => {
    // Le drapeau porte les chiffres tabulaires et le bord droit d'un coup ; à
    // la main, on obtenait l'un sans l'autre une fois sur deux.
    const cell = el().querySelector('td.folddt-cell.is-numeric');
    // La première ligne est au compte : son montant est HT, et le dit (F5).
    expect(cell?.textContent?.trim()).toBe(`96,40 € ${FR.orders.totalPretax}`);
  });

  it('ne dit « HT » que sur une commande au compte (F5)', () => {
    const cells = Array.from(el().querySelectorAll('td.folddt-cell.is-numeric')).map((n) =>
      n.textContent?.trim(),
    );
    expect(cells[1]).toBe('38,20 €');
  });

  it('n’annonce l’origine que lorsqu’elle n’est PAS l’app', () => {
    // L'écrire partout ferait disparaître les deux qui comptent.
    const origins = Array.from(el().querySelectorAll('.origin')).map((n) => n.textContent?.trim());
    // Dans l'ordre des lignes : la saisie de l'équipe, puis le panier récurrent.
    expect(origins).toEqual([FR.orders.originPhone, FR.orders.originRecurring]);
  });

  it('déplie DANS la liste, et une seule à la fois', () => {
    toggles()[0]?.click();
    fixture.detectChanges();
    expect(drawers().length).toBe(1);

    toggles()[1]?.click();
    fixture.detectChanges();
    // La deuxième remplace la première : deux tiroirs ouverts chassent le reste
    // de la liste hors de l'écran, et on est venu comparer.
    expect(drawers().length).toBe(1);
    expect(drawers()[0]?.textContent).toContain(ROWS[1]?.slot ?? '');
  });

  it('le règlement dit aussi OÙ il tombe', () => {
    toggles()[0]?.click();
    fixture.detectChanges();
    expect(drawers()[0]?.textContent).toContain(FR.orders.payAccountNote);
  });

  it('la note RÉPOND au geste, et différemment selon le geste', () => {
    toggles()[0]?.click();
    fixture.detectChanges();
    expect(el().querySelector('.rate-label')?.textContent).toContain(FR.orders.rateIdle);

    stars()[1]?.click();
    fixture.detectChanges();
    expect(el().querySelector('.rate-label')?.textContent).toContain(FR.orders.rateLow);

    stars()[4]?.click();
    fixture.detectChanges();
    expect(el().querySelector('.rate-label')?.textContent).toContain(FR.orders.rateHigh);
  });

  it('remonte le signalement plutôt que de l’ouvrir lui-même', () => {
    // Deux surfaces l'accueillent — feuille montante et tiroir : la table n'a
    // pas à savoir laquelle, sans quoi elles partageraient un état d'ouverture.
    const raised: HistoryOrder[] = [];
    fixture.componentInstance.problemRaised.subscribe((order) => raised.push(order));
    toggles()[0]?.click();
    fixture.detectChanges();
    // Le bouton n'a plus de classe à nous : c'est un `foldButton`, et c'est son
    // INTENTION qu'on vise — la seule chose stable quand l'habillage change.
    el().querySelector<HTMLButtonElement>('button[intent="danger"]')?.click();
    expect(raised.map((o) => o.reference)).toEqual([ROWS[0]?.reference]);
  });

  it('parle la langue de l’app jusque dans le châssis', () => {
    // Les libellés du tiroir viennent de fold, en anglais par défaut : sans les
    // passer, un lecteur d'écran français entendrait « Show details ».
    expect(toggles()[0]?.getAttribute('aria-label')).toBe(FR.orders.expand);
  });

  describe('les commandes des sites (plan des commandes des sites, C2)', () => {
    const base = ROWS[0] as HistoryOrder;
    const withSite: readonly HistoryOrder[] = [
      { ...base, reference: 'CMD-OWN', site: null, org: 'Groupe des Cimes' },
      { ...base, reference: 'CMD-SITE', site: 'Hôtel des Cimes', author: 'passée par Camille D.' },
    ];
    const headers = (): string[] =>
      Array.from(el().querySelectorAll('th, .folddt-card-label, dt')).map(
        (cell) => cell.textContent?.trim() ?? '',
      );

    it('n’a PAS de colonne « Site » quand la liste n’en porte pas', () => {
      fixture.componentRef.setInput('orders', withSite);
      fixture.detectChanges();
      expect(headers()).not.toContain(FR.orders.colSite);
      expect(el().textContent).not.toContain('Hôtel des Cimes');
    });

    it('nomme le site, ou le compte principal pour ses propres commandes', () => {
      fixture.componentRef.setInput('orders', withSite);
      fixture.componentRef.setInput('withSites', true);
      fixture.detectChanges();
      expect(el().textContent).toContain(FR.orders.colSite);
      expect(el().textContent).toContain('Hôtel des Cimes');
      expect(el().textContent).toContain('Groupe des Cimes');
    });

    it('dit qui a passé la commande, sous sa référence', () => {
      fixture.componentRef.setInput('orders', withSite);
      fixture.detectChanges();
      const authors = Array.from(el().querySelectorAll('[data-author]')).map((a) =>
        a.textContent?.trim(),
      );
      expect(authors).toEqual(['passée par Camille D.']);
    });
  });

  describe('les cases du récapitulatif (plan du récapitulatif, R3)', () => {
    const boxes = (): HTMLInputElement[] =>
      Array.from(el().querySelectorAll('input[type="checkbox"]'));

    it('n’en montre aucune hors d’une société', () => {
      expect(boxes()).toEqual([]);
    });

    it('coche une ligne par sa référence, et l’en-tête coche tout ce qui est affiché', () => {
      fixture.componentRef.setInput('selectable', true);
      fixture.detectChanges();
      // L'en-tête, puis une case par ligne.
      expect(boxes().length).toBe(ROWS.length + 1);

      boxes()[1]?.click();
      fixture.detectChanges();
      expect([...fixture.componentInstance.selected()]).toEqual([ROWS[0]?.reference]);

      boxes()[0]?.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.selected().size).toBe(ROWS.length);
    });
  });

  it('facturée hors de l’application : ses mots à la place du total', () => {
    fixture.componentRef.setInput('orders', [
      { ...(ROWS[0] as HistoryOrder), payment: 'billed_outside', total: 0 },
    ]);
    fixture.detectChanges();
    const cell = el().querySelector('td.folddt-cell.is-numeric');
    expect(cell?.textContent?.trim()).toBe('Facturée hors de l’application');
  });

  it('une commande interne ne dit aucun montant dans la colonne du total', () => {
    fixture.componentRef.setInput('orders', [
      { ...(ROWS[0] as HistoryOrder), payment: 'in_house' },
    ]);
    fixture.detectChanges();
    const cell = el().querySelector('td.folddt-cell.is-numeric');
    expect(cell?.textContent?.trim()).toBe(FR.done.inHouse);
  });
});
