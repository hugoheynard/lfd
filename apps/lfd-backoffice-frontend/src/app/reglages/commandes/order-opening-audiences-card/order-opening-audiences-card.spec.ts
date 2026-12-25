import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { OrderOpeningView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import type { OrderOpeningPatch } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { PublicOperationChoice } from '../public-operation-choice/public-operation-choice';
import { OrderOpeningService } from '../order-opening.service';
import { OrderOpeningAudiencesCard } from './order-opening-audiences-card';

/**
 * **① ② sur « Qui commande »** — les interrupteurs de l'ouverture, venus de
 * la page Ouverture : chaque geste passe par une confirmation qui dit son
 * effet, puis la carte relit et rend le réglage à la page.
 */

const OPEN: OrderOpeningView = {
  ordersOpenToB2b: true,
  ordersOpenToB2c: true,
  firstServiceDayB2b: null,
  firstServiceDayB2c: null,
  updatedAt: null,
  updatedBy: null,
};

/** « Aujourd'hui » pour la carte ; les dates des fixtures ne se comparent qu'à lui. */
const TODAY = '2026-10-28';

class FakeOpening {
  readonly patches: OrderOpeningPatch[] = [];
  refusal: unknown = null;

  constructor(private current: OrderOpeningView) {}

  read(): Promise<OrderOpeningView> {
    return Promise.resolve(this.current);
  }

  update(patch: OrderOpeningPatch): Promise<void> {
    this.patches.push(patch);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.current = {
      ordersOpenToB2b: patch.ordersOpenToB2b ?? this.current.ordersOpenToB2b,
      ordersOpenToB2c: patch.ordersOpenToB2c ?? this.current.ordersOpenToB2c,
      firstServiceDayB2b:
        patch.firstServiceDayB2b === undefined
          ? (this.current.firstServiceDayB2b ?? null)
          : patch.firstServiceDayB2b,
      firstServiceDayB2c:
        patch.firstServiceDayB2c === undefined
          ? (this.current.firstServiceDayB2c ?? null)
          : patch.firstServiceDayB2c,
      b2cOperationKey:
        patch.b2cOperationKey === undefined
          ? (this.current.b2cOperationKey ?? null)
          : patch.b2cOperationKey,
      updatedAt: '2026-10-09T08:00:00.000Z',
      updatedBy: 'Hugo',
    };
    return Promise.resolve();
  }
}

interface Mounted {
  readonly fixture: ComponentFixture<OrderOpeningAudiencesCard>;
  readonly emitted: OrderOpeningView[];
}

function mount(
  api: FakeOpening,
  settings: OrderOpeningView = OPEN,
  permissions: readonly StaffPermission[] = ['lfc_order_opening:read', 'lfc_order_opening:write'],
): Mounted {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderOpeningAudiencesCard],
    providers: [
      provideRouter([]),
      { provide: OrderOpeningService, useValue: api },
      { provide: CommerceOperationsService, useValue: { list: () => Promise.resolve([]) } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderOpeningAudiencesCard);
  fixture.componentRef.setInput('settings', settings);
  fixture.componentRef.setInput('exemptions', []);
  fixture.componentRef.setInput('today', TODAY);
  const emitted: OrderOpeningView[] = [];
  // La page tient le réglage : elle le rend à la carte dès qu'il est relu.
  fixture.componentInstance.changed.subscribe((view) => {
    emitted.push(view);
    fixture.componentRef.setInput('settings', view);
  });
  fixture.detectChanges();
  return { fixture, emitted };
}

const host = (fixture: ComponentFixture<OrderOpeningAudiencesCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const row = (
  fixture: ComponentFixture<OrderOpeningAudiencesCard>,
  audience: string,
): HTMLElement => {
  const found = host(fixture).querySelector<HTMLElement>(`li[data-audience="${audience}"]`);
  if (found === null) {
    throw new Error(`Pas de ligne ${audience}.`);
  }
  return found;
};

const buttonIn = (scope: HTMLElement, label: string): HTMLButtonElement => {
  const found = Array.from(scope.querySelectorAll('button')).find(
    (button) => (button.textContent ?? '').trim() === label,
  );
  if (found === undefined) {
    throw new Error(`Pas de bouton « ${label} ».`);
  }
  return found;
};

const confirmButtons = (
  scope: HTMLElement,
): { readonly confirm: HTMLButtonElement; readonly cancel: HTMLButtonElement } => {
  const [confirm, cancel] = Array.from(
    scope.querySelectorAll<HTMLButtonElement>('[role="group"] button'),
  );
  if (confirm === undefined || cancel === undefined) {
    throw new Error('Pas de confirmation ouverte.');
  }
  return { confirm, cancel };
};

const dateInput = (
  fixture: ComponentFixture<OrderOpeningAudiencesCard>,
  audience: string,
): HTMLInputElement => {
  const input = row(fixture, audience).querySelector<HTMLInputElement>('fold-date input');
  if (input === null) {
    throw new Error('Pas de champ date.');
  }
  return input;
};

async function settle(fixture: ComponentFixture<OrderOpeningAudiencesCard>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('OrderOpeningAudiencesCard', () => {
  it('montre les deux clientèles, leur phrase, et mène aux exemptions', () => {
    const { fixture } = mount(new FakeOpening(OPEN));

    expect(row(fixture, 'b2b').textContent).toContain(
      'Ouverte : les pros commandent pour n’importe quel jour servi.',
    );
    expect(row(fixture, 'b2c').textContent).toContain('Particuliers');
    const link = host(fixture).querySelector('a[href="/reglages/commandes/ouverture"]');
    expect(link?.textContent).toContain('Exemptions ③');
  });

  it('sans `lfc_order_opening:write`, montre l’état sans aucun geste', () => {
    const { fixture } = mount(new FakeOpening(OPEN), OPEN, ['lfc_order_opening:read']);

    expect(host(fixture).querySelector('fold-inline-confirm')).toBeNull();
    expect(host(fixture).querySelector('li button')).toBeNull();
    expect(dateInput(fixture, 'b2b').readOnly).toBe(true);
  });

  it("n'écrit rien au premier clic : la confirmation dit d'abord l'effet", () => {
    const api = new FakeOpening(OPEN);
    const { fixture } = mount(api);

    buttonIn(row(fixture, 'b2c'), 'Fermer').click();
    fixture.detectChanges();

    expect(api.patches).toEqual([]);
    expect(row(fixture, 'b2c').textContent).toContain(
      'Les particuliers ne pourront plus passer de commande',
    );
  });

  it('ferme une clientèle à la confirmation, relit, et rend le réglage à la page', async () => {
    const api = new FakeOpening(OPEN);
    const { fixture, emitted } = mount(api);

    buttonIn(row(fixture, 'b2b'), 'Fermer').click();
    fixture.detectChanges();
    confirmButtons(row(fixture, 'b2b')).confirm.click();
    await settle(fixture);

    expect(api.patches).toEqual([{ ordersOpenToB2b: false }]);
    expect(emitted.map((view) => view.ordersOpenToB2b)).toEqual([false]);
    expect(row(fixture, 'b2b').textContent).toContain('Fermée');
    expect(buttonIn(row(fixture, 'b2b'), 'Rouvrir')).toBeDefined();
    expect(host(fixture).textContent).toContain('Dernier réglage par Hugo');
  });

  it('dit un refus du serveur, ne rend rien et garde l’état servi', async () => {
    const api = new FakeOpening(OPEN);
    api.refusal = new Error('refusé');
    const { fixture, emitted } = mount(api);

    buttonIn(row(fixture, 'b2b'), 'Fermer').click();
    fixture.detectChanges();
    confirmButtons(row(fixture, 'b2b')).confirm.click();
    await settle(fixture);

    expect(emitted).toEqual([]);
    expect(host(fixture).querySelector('fold-callout[variant="alert"]')).not.toBeNull();
    expect(row(fixture, 'b2b').textContent).toContain('Ouverte');
  });

  describe('le premier jour commandable', () => {
    it('envoie la date à « Enregistrer », après confirmation, puis vide la saisie', async () => {
      const api = new FakeOpening(OPEN);
      const { fixture, emitted } = mount(api);
      const input = dateInput(fixture, 'b2b');

      expect(buttonIn(row(fixture, 'b2b'), 'Enregistrer').disabled).toBe(true);
      input.value = '2026-11-02';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      buttonIn(row(fixture, 'b2b'), 'Enregistrer').click();
      fixture.detectChanges();
      expect(api.patches).toEqual([]);
      expect(row(fixture, 'b2b').textContent).toContain(
        'Les pros pourront commander dès maintenant, mais seulement pour un retrait ou une livraison à partir du lundi 2 novembre.',
      );

      confirmButtons(row(fixture, 'b2b')).confirm.click();
      await settle(fixture);

      expect(api.patches).toEqual([{ firstServiceDayB2b: '2026-11-02' }]);
      expect(emitted.at(-1)?.firstServiceDayB2b).toBe('2026-11-02');
      expect(dateInput(fixture, 'b2b').value).toBe('2026-11-02');
      expect(buttonIn(row(fixture, 'b2b'), 'Enregistrer').disabled).toBe(true);
    });

    it('vide la date par « Aucune », après confirmation', async () => {
      const served = { ...OPEN, firstServiceDayB2c: '2026-10-30' };
      const api = new FakeOpening(served);
      const { fixture } = mount(api, served);

      expect(buttonIn(row(fixture, 'b2b'), 'Aucune').disabled).toBe(true);
      buttonIn(row(fixture, 'b2c'), 'Aucune').click();
      fixture.detectChanges();
      confirmButtons(row(fixture, 'b2c')).confirm.click();
      await settle(fixture);

      expect(api.patches).toEqual([{ firstServiceDayB2c: null }]);
      expect(dateInput(fixture, 'b2c').value).toBe('');
    });

    it('annuler la confirmation n’envoie rien', async () => {
      const api = new FakeOpening(OPEN);
      const { fixture } = mount(api);
      const input = dateInput(fixture, 'b2c');
      input.value = '2026-11-02';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      buttonIn(row(fixture, 'b2c'), 'Enregistrer').click();
      fixture.detectChanges();
      confirmButtons(row(fixture, 'b2c')).cancel.click();
      await settle(fixture);

      expect(api.patches).toEqual([]);
    });
  });

  describe('ce que voient les particuliers', () => {
    const choice = (fixture: ComponentFixture<OrderOpeningAudiencesCard>): PublicOperationChoice =>
      fixture.debugElement.query(By.directive(PublicOperationChoice))
        .componentInstance as PublicOperationChoice;

    it('ne se règle que sur la ligne des particuliers', () => {
      const { fixture } = mount(new FakeOpening(OPEN));

      expect(row(fixture, 'b2c').querySelector('app-public-operation-choice')).not.toBeNull();
      expect(row(fixture, 'b2b').querySelector('app-public-operation-choice')).toBeNull();
    });

    it('envoie la seule clé choisie, relit et rend le réglage', async () => {
      const api = new FakeOpening(OPEN);
      const { fixture, emitted } = mount(api);

      choice(fixture).chosen.emit('galette-2027');
      await settle(fixture);
      choice(fixture).chosen.emit(null);
      await settle(fixture);

      expect(api.patches).toEqual([{ b2cOperationKey: 'galette-2027' }, { b2cOperationKey: null }]);
      expect(emitted.map((view) => view.b2cOperationKey)).toEqual(['galette-2027', null]);
    });

    it('montre tel quel le refus du serveur', async () => {
      const api = new FakeOpening(OPEN);
      api.refusal = { status: 409, error: { message: 'L’opération « Galette » est masquée.' } };
      const { fixture, emitted } = mount(api);

      choice(fixture).chosen.emit('galette-2027');
      await settle(fixture);

      expect(emitted).toEqual([]);
      expect(host(fixture).querySelector('fold-callout[variant="alert"]')?.textContent).toContain(
        'L’opération « Galette » est masquée.',
      );
    });
  });
});
