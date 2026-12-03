import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { DeliveryAddressView } from '@lfd/contracts';
import { CompanyAddressesCard } from '@lfd/b2b-ui/company';
import { beforeEach, describe, expect, it } from 'vitest';

/**
 * Une adresse en **zone générée** (plan `plan-fenetres-par-zone.md`, § 3.5) :
 * ses fenêtres du commercial restent affichées, grisées, avec la mention
 * « remplacées par la zone » — elles ne sont plus proposées, mais pas effacées.
 */
const ADRESSE: DeliveryAddressView = {
  id: 'addr_1',
  label: 'Boutique',
  ligne1: '12 avenue Foch',
  ligne2: '',
  codePostal: '73150',
  ville: 'Val d’Isère',
  pays: 'France',
  isDefault: true,
  procedureStepCount: 0,
  depositAllowed: false,
  specs: {
    note: '',
    slotList: { mode: 'everyday', slots: [] },
    windowMode: 'deadline',
    deadlines: { mode: 'everyday', times: ['06:00'] },
    deliveryContact: null,
    gps: null,
    signatureRequired: false,
  },
};

@Component({
  imports: [CompanyAddressesCard],
  template: `<lfd-company-addresses-card
    [deliveries]="deliveries"
    [replacedWindowsAddressIds]="replaced()"
  />`,
})
class Host {
  readonly deliveries: readonly DeliveryAddressView[] = [ADRESSE];
  readonly replaced = input<ReadonlySet<string>>(new Set<string>());
}

function expanded(replaced: ReadonlySet<string>): HTMLElement {
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('replaced', replaced);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const toggle = [...host.querySelectorAll('button')].find((button) =>
    (button.textContent ?? '').includes('Voir détails'),
  );
  toggle?.click();
  fixture.detectChanges();
  return host;
}

describe('carte adresses — fenêtres remplacées par la zone', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('grise les fenêtres et dit qu’elles sont remplacées, sans les cacher', () => {
    const host = expanded(new Set(['addr_1']));

    expect(host.querySelector('[data-windows-replaced]')).not.toBeNull();
    expect(host.textContent).toContain('remplacées par la zone');
    expect(host.textContent).toContain('avant 06:00');
  });

  it('hors zone générée, rien ne change', () => {
    const host = expanded(new Set());

    expect(host.querySelector('[data-windows-replaced]')).toBeNull();
    expect(host.textContent).not.toContain('remplacées par la zone');
  });
});

/** Une adresse sans aucune heure inscrite par le commercial. */
const SANS_HEURE: DeliveryAddressView = {
  ...ADRESSE,
  specs: { ...ADRESSE.specs, deadlines: { mode: 'everyday', times: [] } },
};

@Component({
  imports: [CompanyAddressesCard],
  template: `<lfd-company-addresses-card
    [deliveries]="deliveries"
    [replacedWindowsAddressIds]="replaced()"
  />`,
})
class BareHost {
  readonly deliveries: readonly DeliveryAddressView[] = [SANS_HEURE];
  readonly replaced = input<ReadonlySet<string>>(new Set<string>());
}

function bare(replaced: ReadonlySet<string>): string {
  const fixture = TestBed.createComponent(BareHost);
  fixture.componentRef.setInput('replaced', replaced);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('carte adresses — utilisable pour les commandes', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('sans heure du commercial, en zone générée : utilisable, la zone propose les siennes', () => {
    expect(bare(new Set(['addr_1']))).not.toContain('pas utilisable pour les commandes');
  });

  it('sans heure du commercial, hors zone générée : pas utilisable', () => {
    expect(bare(new Set())).toContain('pas utilisable pour les commandes');
  });
});
