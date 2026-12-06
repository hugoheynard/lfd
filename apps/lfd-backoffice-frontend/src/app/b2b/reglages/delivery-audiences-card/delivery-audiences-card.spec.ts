import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { DeliveryAvailabilityView } from '@lfd/contracts';
import type { DeliveryAvailabilityPatch, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryAvailabilityService } from '../delivery-availability.service';
import { DeliveryAudiencesCard } from './delivery-audiences-card';

/**
 * **④ sur « Qui commande »** — venue de la page des zones : les cases posent
 * un brouillon, seul « Enregistrer » écrit, retirer la livraison à une
 * clientèle s'annonce avant, et le réglage relu remonte à la page.
 */

const OPEN: DeliveryAvailabilityView = {
  openToB2b: true,
  openToB2c: true,
  windowMode: 'slot',
  updatedAt: null,
  updatedBy: null,
};

class FakeSettings {
  readonly patches: DeliveryAvailabilityPatch[] = [];
  refusal: unknown = null;

  constructor(private current: DeliveryAvailabilityView) {}

  read(): Promise<DeliveryAvailabilityView> {
    return Promise.resolve(this.current);
  }

  update(patch: DeliveryAvailabilityPatch): Promise<void> {
    this.patches.push(patch);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.current = {
      ...this.current,
      openToB2b: patch.openToB2b ?? this.current.openToB2b,
      openToB2c: patch.openToB2c ?? this.current.openToB2c,
      updatedBy: 'Hugo',
    };
    return Promise.resolve();
  }
}

interface Mounted {
  readonly fixture: ComponentFixture<DeliveryAudiencesCard>;
  readonly emitted: DeliveryAvailabilityView[];
}

function mount(
  api: FakeSettings,
  served: DeliveryAvailabilityView = OPEN,
  granted: readonly StaffPermission[] = [
    'delivery_availability:read',
    'delivery_availability:write',
  ],
): Mounted {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DeliveryAudiencesCard],
    providers: [
      { provide: DeliveryAvailabilityService, useValue: api },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(DeliveryAudiencesCard);
  fixture.componentRef.setInput('settings', served);
  const emitted: DeliveryAvailabilityView[] = [];
  fixture.componentInstance.changed.subscribe((view) => {
    emitted.push(view);
    fixture.componentRef.setInput('settings', view);
  });
  fixture.detectChanges();
  return { fixture, emitted };
}

const host = (fixture: ComponentFixture<DeliveryAudiencesCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const saveButton = (fixture: ComponentFixture<DeliveryAudiencesCard>): HTMLButtonElement | null =>
  host(fixture).querySelector<HTMLButtonElement>('[data-delivery-audiences-save]');

describe('DeliveryAudiencesCard', () => {
  it('ne dit rien de fermé, et n’a rien à enregistrer, quand rien ne change', () => {
    const { fixture } = mount(new FakeSettings(OPEN));

    expect(host(fixture).textContent).not.toContain('ne peuvent plus choisir la livraison');
    expect(host(fixture).querySelector('[data-delivery-closing]')).toBeNull();
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('écrit en clair ce qu’une case décochée retire', () => {
    const served = { ...OPEN, openToB2c: false };
    const { fixture } = mount(new FakeSettings(served), served);

    expect(host(fixture).textContent).toContain(
      'Les particuliers ne peuvent plus choisir la livraison.',
    );
  });

  it('🔴 décocher n’écrit rien, et avertit AVANT d’enregistrer', () => {
    const api = new FakeSettings(OPEN);
    const { fixture } = mount(api);

    fixture.componentInstance['set']('b2c', false);
    fixture.detectChanges();

    expect(api.patches).toEqual([]);
    expect(host(fixture).querySelector('[data-delivery-closing]')?.textContent).toContain(
      'retire la livraison aux particuliers',
    );
    expect(saveButton(fixture)?.disabled).toBe(false);
  });

  it('enregistre la seule case changée, relit et rend le réglage', async () => {
    const api = new FakeSettings(OPEN);
    const { fixture, emitted } = mount(api);

    fixture.componentInstance['set']('b2b', false);
    await fixture.componentInstance['save']();
    fixture.detectChanges();

    expect(api.patches).toEqual([{ openToB2b: false }]);
    expect(emitted.map((view) => view.openToB2b)).toEqual([false]);
    expect(host(fixture).querySelector('[data-delivery-closing]')).toBeNull();
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('un refus garde le brouillon, ne rend rien, et le dit', async () => {
    const api = new FakeSettings(OPEN);
    api.refusal = { status: 403, error: { message: 'Droit insuffisant.' } };
    const { fixture, emitted } = mount(api);

    fixture.componentInstance['set']('b2c', false);
    await fixture.componentInstance['save']();
    fixture.detectChanges();

    expect(emitted).toEqual([]);
    expect(fixture.componentInstance['draft']()).toEqual({ openToB2b: true, openToB2c: false });
    expect(host(fixture).querySelector('fold-callout[variant="alert"]')?.textContent).toContain(
      'Droit insuffisant.',
    );
  });

  it('en lecture seule, montre les cases figées, sans « Enregistrer »', () => {
    const { fixture } = mount(new FakeSettings(OPEN), OPEN, ['delivery_availability:read']);

    expect(saveButton(fixture)).toBeNull();
    expect(host(fixture).textContent).not.toContain('Enregistrer');
  });
});
