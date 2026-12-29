import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { DeliveryAvailabilityView } from '@lfd/contracts';
import type { DeliveryAvailabilityPatch, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryAvailabilityService } from '../delivery-availability.service';
import { DeliveryAudiencesCard } from './delivery-audiences-card';

/**
 * **④ sur « Qui commande »** — chaque bascule se confirme, et la
 * confirmation dit ce qu'elle retire ; le réglage relu remonte à la page.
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
      openToB2cStaff: patch.openToB2cStaff ?? this.current.openToB2cStaff,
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

const row = (fixture: ComponentFixture<DeliveryAudiencesCard>, audience: string): HTMLElement => {
  const found = host(fixture).querySelector<HTMLElement>(`[data-delivery="${audience}"]`);
  if (found === null) {
    throw new Error(`Pas de ligne ${audience}.`);
  }
  return found;
};

/** Ouvre la confirmation d'une ligne, et rend son bouton de confirmation. */
function propose(
  fixture: ComponentFixture<DeliveryAudiencesCard>,
  audience: string,
): HTMLButtonElement {
  row(fixture, audience).querySelector<HTMLButtonElement>('button')?.click();
  fixture.detectChanges();
  const confirm = row(fixture, audience).querySelector<HTMLButtonElement>('[role="group"] button');
  if (confirm === null) {
    throw new Error('Pas de confirmation ouverte.');
  }
  return confirm;
}

async function settle(fixture: ComponentFixture<DeliveryAudiencesCard>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('DeliveryAudiencesCard', () => {
  it('dit l’état de chaque clientèle, et ce qu’une fermeture retire', () => {
    const served = { ...OPEN, openToB2c: false };
    const { fixture } = mount(new FakeSettings(served), served);

    expect(row(fixture, 'b2b').textContent).toContain('Proposée');
    expect(row(fixture, 'b2b').textContent).not.toContain('ne peuvent plus');
    expect(row(fixture, 'b2c').textContent).toContain('Fermée');
    expect(row(fixture, 'b2c').textContent).toContain(
      'Les particuliers ne peuvent plus choisir la livraison.',
    );
  });

  it('🔴 le premier clic n’écrit rien, et dit ce que fermer retire', () => {
    const api = new FakeSettings(OPEN);
    const { fixture } = mount(api);

    propose(fixture, 'b2c');

    expect(api.patches).toEqual([]);
    expect(row(fixture, 'b2c').textContent).toContain(
      'La livraison ne sera plus proposée aux particuliers dans la boutique.',
    );
  });

  it('ouvre à l’équipe seule : la boutique reste fermée aux particuliers', async () => {
    const closed = { ...OPEN, openToB2c: false };
    const api = new FakeSettings(closed);
    const { fixture } = mount(api, closed);
    // Sans réglage à elle, l'équipe suit celui des particuliers.
    expect(row(fixture, 'b2c-staff').textContent).toContain('Fermée');

    propose(fixture, 'b2c-staff').click();
    await settle(fixture);

    expect(api.patches).toEqual([{ openToB2cStaff: true }]);
    expect(row(fixture, 'b2c-staff').textContent).toContain('Proposée');
    expect(row(fixture, 'b2c').textContent).toContain('Fermée');
  });

  it('confirmée, n’envoie que cette clientèle, relit et rend le réglage', async () => {
    const api = new FakeSettings(OPEN);
    const { fixture, emitted } = mount(api);

    propose(fixture, 'b2b').click();
    await settle(fixture);

    expect(api.patches).toEqual([{ openToB2b: false }]);
    expect(emitted.map((view) => view.openToB2b)).toEqual([false]);
    expect(row(fixture, 'b2b').textContent).toContain('Rouvrir');
  });

  it('un refus ne rend rien, garde l’état servi, et le dit', async () => {
    const api = new FakeSettings(OPEN);
    api.refusal = { status: 403, error: { message: 'Droit insuffisant.' } };
    const { fixture, emitted } = mount(api);

    propose(fixture, 'b2c').click();
    await settle(fixture);

    expect(emitted).toEqual([]);
    expect(row(fixture, 'b2c').textContent).toContain('Proposée');
    expect(host(fixture).querySelector('fold-callout[variant="alert"]')?.textContent).toContain(
      'Droit insuffisant.',
    );
  });

  it('en lecture seule, dit l’état sans aucun geste', () => {
    const { fixture } = mount(new FakeSettings(OPEN), OPEN, ['delivery_availability:read']);

    expect(row(fixture, 'b2b').textContent).toContain('Proposée');
    expect(host(fixture).querySelector('button')).toBeNull();
  });
});
