import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrderOpeningView } from '@lfd/contracts';
import type { OrderOpeningExemptionView, StaffPermission } from '@lfd/backoffice-contracts';
import type { OrderOpeningPatch } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderOpeningExemptionsCard } from '../order-opening-exemptions-card/order-opening-exemptions-card';
import { OrderOpeningExemptionsService } from '../order-opening-exemptions.service';
import { OrderOpeningService } from '../order-opening.service';
import { OrderOpeningPage } from './order-opening-page';

/**
 * **Ouverture de la boutique** : l'état de chaque clientèle, l'encadré de
 * fermeture et les exemptions. Les interrupteurs ① ② se règlent dans « Qui
 * commande » (`qui-commande.md`, § 3) : la page y renvoie.
 */

const OPEN: OrderOpeningView = {
  ordersOpenToB2b: true,
  ordersOpenToB2c: true,
  firstServiceDayB2b: null,
  firstServiceDayB2c: null,
  updatedAt: null,
  updatedBy: null,
};

class FakeOpening {
  readonly patches: OrderOpeningPatch[] = [];
  refusal: unknown = null;

  constructor(private current: OrderOpeningView | Error) {}

  read(): Promise<OrderOpeningView> {
    return this.current instanceof Error
      ? Promise.reject(this.current)
      : Promise.resolve(this.current);
  }

  /** Comme la route : `204`, aucun corps. */
  update(patch: OrderOpeningPatch): Promise<void> {
    this.patches.push(patch);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    const base = this.current instanceof Error ? OPEN : this.current;
    this.current = {
      ordersOpenToB2b: patch.ordersOpenToB2b ?? base.ordersOpenToB2b,
      ordersOpenToB2c: patch.ordersOpenToB2c ?? base.ordersOpenToB2c,
      firstServiceDayB2b:
        patch.firstServiceDayB2b === undefined
          ? (base.firstServiceDayB2b ?? null)
          : patch.firstServiceDayB2b,
      firstServiceDayB2c:
        patch.firstServiceDayB2c === undefined
          ? (base.firstServiceDayB2c ?? null)
          : patch.firstServiceDayB2c,
      updatedAt: '2026-10-09T08:00:00.000Z',
      updatedBy: 'Hugo',
    };
    return Promise.resolve();
  }
}

/** Les exemptions servies, et les retraits demandés. */
class FakeExemptions {
  readonly withdrawn: string[] = [];

  constructor(private current: readonly OrderOpeningExemptionView[] = []) {}

  list(): Promise<readonly OrderOpeningExemptionView[]> {
    return Promise.resolve(this.current);
  }

  withdraw(id: string): Promise<void> {
    this.withdrawn.push(id);
    this.current = this.current.filter((exemption) => exemption.id !== id);
    return Promise.resolve();
  }
}

/** « Aujourd'hui » pour la page ; les dates des fixtures ne se comparent qu'à lui. */
const TODAY = '2026-10-28';

const PAUL: OrderOpeningExemptionView = {
  id: 'ex_1',
  kind: 'company',
  companyId: 'c1',
  label: 'Chez Paul',
  grantedAt: '2026-10-26T08:00:00.000Z',
  grantedBy: 'Colette Martin',
};

async function mount(
  api: FakeOpening,
  permissions: readonly StaffPermission[] = ['lfc_order_opening:read', 'lfc_order_opening:write'],
  exemptions: FakeExemptions = new FakeExemptions(),
): Promise<ComponentFixture<OrderOpeningPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderOpeningPage],
    providers: [
      provideRouter([]),
      { provide: OrderOpeningService, useValue: api },
      { provide: OrderOpeningExemptionsService, useValue: exemptions },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderOpeningPage);
  // Le jour est l'horloge des dates saisies : figé, aucune date de fixture ne vieillit.
  fixture.componentInstance['today'].set(TODAY);
  fixture.detectChanges();
  await fixture.whenStable();
  // Deux lectures en parallèle : une macrotâche laisse leurs promesses se régler.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<OrderOpeningPage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const row = (fixture: ComponentFixture<OrderOpeningPage>, audience: string): HTMLElement => {
  const found = host(fixture).querySelector<HTMLElement>(`li[data-audience="${audience}"]`);
  if (found === null) {
    throw new Error(`Pas de ligne ${audience}.`);
  }
  return found;
};

describe('OrderOpeningPage', () => {
  it('montre les deux clientèles, ouvertes, avec leur phrase', async () => {
    const fixture = await mount(new FakeOpening(OPEN));
    const text = host(fixture).textContent ?? '';

    expect(text).toContain('Pros');
    expect(text).toContain('Ouverte : les pros commandent pour n’importe quel jour servi.');
    expect(text).toContain('Particuliers');
    expect(text).toContain('Ouverte : les particuliers commandent pour n’importe quel jour servi.');
    expect(row(fixture, 'b2b').textContent).toContain('Ouverte');
    expect(row(fixture, 'b2c').textContent).toContain('Ouverte');
  });

  it('dit l’état d’une clientèle fermée, et sa date à la réouverture', async () => {
    const fixture = await mount(
      new FakeOpening({ ...OPEN, ordersOpenToB2c: false, firstServiceDayB2c: '2026-11-02' }),
    );

    expect(row(fixture, 'b2c').textContent).toContain('Fermée');
    expect(row(fixture, 'b2c').querySelector('[data-rule]')?.textContent).toContain(
      'à partir du lundi 2 novembre',
    );
  });

  it('n’a plus d’interrupteur ni de date, même avec le droit d’écrire, et renvoie à Qui commande', async () => {
    const fixture = await mount(new FakeOpening(OPEN));

    expect(host(fixture).querySelector('[data-opening-state] fold-inline-confirm')).toBeNull();
    expect(host(fixture).querySelector('li button')).toBeNull();
    expect(host(fixture).querySelector('fold-date')).toBeNull();
    const link = host(fixture).querySelector<HTMLAnchorElement>('[data-settle-link]');
    expect(link?.getAttribute('href')).toBe('/reglages/commandes/qui-commande');
    expect(link?.textContent).toContain('Régler dans Qui commande');
  });

  it('propose de réessayer quand la lecture échoue', async () => {
    const fixture = await mount(new FakeOpening(new Error('panne')));

    expect(host(fixture).textContent).toContain("Impossible de charger l'ouverture de la boutique");
  });

  it('ne dit rien en tête quand tout est ouvert', async () => {
    const fixture = await mount(new FakeOpening(OPEN));

    expect(host(fixture).querySelector('[data-closure-notice]')).toBeNull();
  });

  it('dit en tête la fermeture aux pros, ce qu’elle veut dire, et l’absence d’exemption', async () => {
    const fixture = await mount(new FakeOpening({ ...OPEN, ordersOpenToB2b: false }));
    const notice = host(fixture).querySelector('[data-closure-notice]')?.textContent ?? '';

    expect(notice).toContain('La boutique est fermée aux pros');
    expect(notice).toContain('Le catalogue et les prix restent visibles');
    expect(notice).toContain('Aucune exemption active');
  });

  it('dit la fermeture aux particuliers', async () => {
    const fixture = await mount(new FakeOpening({ ...OPEN, ordersOpenToB2c: false }));

    expect(host(fixture).querySelector('[data-closure-notice]')?.textContent).toContain(
      'La boutique est fermée aux particuliers',
    );
  });

  it('dit la fermeture à tous, avec le nombre d’exemptions actives', async () => {
    const fixture = await mount(
      new FakeOpening({ ...OPEN, ordersOpenToB2b: false, ordersOpenToB2c: false }),
      undefined,
      new FakeExemptions([
        PAUL,
        { ...PAUL, id: 'ex_2', kind: 'email', companyId: null, label: 'jean@folie.fr' },
      ]),
    );
    const notice = host(fixture).querySelector('[data-closure-notice]')?.textContent ?? '';

    expect(notice).toContain('La boutique est fermée à tous');
    expect(notice).toContain('2 exemptions actives');
  });

  it('liste les exemptions, et retire celle qu’on confirme', async () => {
    const exemptions = new FakeExemptions([PAUL]);
    const fixture = await mount(new FakeOpening(OPEN), undefined, exemptions);

    expect(host(fixture).querySelector('[data-exemption="ex_1"]')?.textContent).toContain(
      'Chez Paul',
    );
    expect(host(fixture).querySelector('[data-exemption="ex_1"] fold-danger-zone')).not.toBeNull();

    const card = fixture.debugElement.query(
      (node) => node.name === 'app-order-opening-exemptions-card',
    );
    await (card.componentInstance as OrderOpeningExemptionsCard)['withdraw'](PAUL);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(exemptions.withdrawn).toEqual(['ex_1']);
    expect(host(fixture).querySelector('[data-exemption="ex_1"]')).toBeNull();
    expect(host(fixture).textContent).toContain('Aucune exemption');
  });

  it('sans le droit d’écrire, liste les exemptions sans geste', async () => {
    const fixture = await mount(
      new FakeOpening(OPEN),
      ['lfc_order_opening:read'],
      new FakeExemptions([PAUL]),
    );

    expect(host(fixture).querySelector('[data-exemption="ex_1"]')).not.toBeNull();
    expect(host(fixture).querySelector('fold-danger-zone')).toBeNull();
    expect(host(fixture).querySelector('[data-add-exemption]')).toBeNull();
  });
});
