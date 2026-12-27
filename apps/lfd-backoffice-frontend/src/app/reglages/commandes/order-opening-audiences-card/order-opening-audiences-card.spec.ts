import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { OrderOpeningView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import type { OrderOpeningPatch } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { PublicOperationChoice } from '../public-operation-choice/public-operation-choice';
import { OrderOpeningService } from '../order-opening.service';
import { FirstDayDialog } from './first-day-dialog/first-day-dialog';
import { OrderOpeningAudiencesCard } from './order-opening-audiences-card';

/**
 * **① ② sur « Qui commande »** — fermer ou rouvrir passe par une
 * confirmation qui dit son effet, la date par son dialogue ; le réglage relu
 * remonte à la page.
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
  readonly open: ReturnType<typeof vi.fn>;
}

function mount(
  api: FakeOpening,
  settings: OrderOpeningView = OPEN,
  permissions: readonly StaffPermission[] = ['lfc_order_opening:read', 'lfc_order_opening:write'],
  dialogResult?: OrderOpeningView,
): Mounted {
  const open = vi.fn(() => ({ closed: Promise.resolve(dialogResult) }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderOpeningAudiencesCard],
    providers: [
      { provide: OrderOpeningService, useValue: api },
      { provide: FoldPanelHostService, useValue: { open } },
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
  return { fixture, emitted, open };
}

const host = (fixture: ComponentFixture<OrderOpeningAudiencesCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const row = (
  fixture: ComponentFixture<OrderOpeningAudiencesCard>,
  audience: string,
): HTMLElement => {
  const found = host(fixture).querySelector<HTMLElement>(`[data-audience="${audience}"]`);
  if (found === null) {
    throw new Error(`Pas de carte ${audience}.`);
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

async function settle(fixture: ComponentFixture<OrderOpeningAudiencesCard>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('OrderOpeningAudiencesCard', () => {
  it('montre les deux clientèles, et leur phrase', () => {
    const { fixture } = mount(new FakeOpening(OPEN));

    expect(row(fixture, 'b2b').textContent).toContain(
      'Ouverte : les pros commandent pour n’importe quel jour servi.',
    );
    expect(row(fixture, 'b2c').textContent).toContain('Particuliers');
  });

  it('sans `lfc_order_opening:write`, montre l’état sans aucun geste', () => {
    const { fixture } = mount(new FakeOpening(OPEN), OPEN, ['lfc_order_opening:read']);

    expect(host(fixture).querySelector('fold-inline-confirm')).toBeNull();
    expect(host(fixture).querySelector('button')).toBeNull();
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

  describe('le premier jour servi', () => {
    const SERVED = { ...OPEN, firstServiceDayB2b: '2026-11-02' };
    const firstDay = (fixture: ComponentFixture<OrderOpeningAudiencesCard>, audience: string) =>
      row(fixture, audience).querySelector<HTMLElement>('[data-first-day]');

    it('se lit sur chaque carte, « Aucune date » quand rien ne restreint', () => {
      const { fixture } = mount(new FakeOpening(SERVED), SERVED);

      expect(firstDay(fixture, 'b2b')?.textContent).toContain('lundi 2 novembre');
      expect(firstDay(fixture, 'b2c')?.textContent).toContain('Aucune date');
    });

    it('s’ouvre dans son dialogue, et rend à la page ce qu’il a relu', async () => {
      const { fixture, emitted, open } = mount(new FakeOpening(OPEN), OPEN, undefined, SERVED);

      row(fixture, 'b2b').querySelector<HTMLButtonElement>('[data-edit-first-day]')?.click();
      await settle(fixture);

      expect(open).toHaveBeenCalledWith(FirstDayDialog, {
        data: { audience: 'b2b', firstDay: null, today: TODAY },
      });
      expect(emitted).toEqual([SERVED]);
    });

    it('un dialogue annulé ne rend rien', async () => {
      const { fixture, emitted } = mount(new FakeOpening(OPEN));

      row(fixture, 'b2c').querySelector<HTMLButtonElement>('[data-edit-first-day]')?.click();
      await settle(fixture);

      expect(emitted).toEqual([]);
    });
  });

  it('ce que voient les particuliers ne se règle que sur leur carte, et remonte', () => {
    const { fixture, emitted } = mount(new FakeOpening(OPEN));
    expect(row(fixture, 'b2b').querySelector('app-public-operation-choice')).toBeNull();
    const choice = fixture.debugElement.query(By.directive(PublicOperationChoice))
      .componentInstance as PublicOperationChoice;
    const view = { ...OPEN, b2cOperationKey: 'galette-2027' };

    choice.changed.emit(view);

    expect(emitted).toEqual([view]);
  });
});
