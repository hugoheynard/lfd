import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  CounterOpeningSettingsPayload,
  CounterOpeningSettingsView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import {
  COUNTER_ACCOUNT_HELP,
  PROSPECT_HELP,
} from '../../../comptoir/nouvelle-commande-pro/account-kinds-help';
import { CounterOpeningsService } from '../counter-openings.service';
import { CounterOpeningsCard } from './counter-openings-card';

const UNSET: CounterOpeningSettingsView = {
  counterAccountsEnabled: true,
  prospectsEnabled: true,
  updatedAt: null,
  updatedByStaffId: null,
  updatedByName: null,
};
const WRITE: readonly StaffPermission[] = ['lfc_order_settings:read', 'lfc_order_settings:write'];

async function mount(permissions: readonly StaffPermission[] = WRITE, refuse = false) {
  const sent: CounterOpeningSettingsPayload[] = [];
  let current = UNSET;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CounterOpeningsService,
        useValue: {
          read: () => Promise.resolve(current),
          set: (payload: CounterOpeningSettingsPayload) => {
            sent.push(payload);
            if (refuse) {
              return Promise.reject(new Error('503'));
            }
            current = {
              ...payload,
              updatedAt: '2026-01-02T10:00:00.000Z',
              updatedByStaffId: 'st_1',
              updatedByName: 'Léa Martin',
            };
            return Promise.resolve();
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(CounterOpeningsCard);
  await settle(fixture);
  return { fixture, sent };
}

async function settle(fixture: ComponentFixture<CounterOpeningsCard>): Promise<void> {
  for (let tick = 0; tick < 3; tick += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  fixture.detectChanges();
}

function box(fixture: ComponentFixture<CounterOpeningsCard>, name: string): HTMLInputElement {
  const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    `[data-${name}] input[type="checkbox"]`,
  );
  if (input === null) {
    throw new Error(`Pas de case ${name}.`);
  }
  return input;
}

const text = (fixture: ComponentFixture<CounterOpeningsCard>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

describe('CounterOpeningsCard', () => {
  it('jamais réglé : les deux cochés', async () => {
    const { fixture } = await mount();
    expect(box(fixture, 'counter-accounts-enabled').checked).toBe(true);
    expect(box(fixture, 'prospects-enabled').checked).toBe(true);
    expect(text(fixture)).toContain('Jamais réglé');
  });

  it('désactive l’un sans toucher l’autre, puis relit l’auteur', async () => {
    const { fixture, sent } = await mount();
    box(fixture, 'prospects-enabled').click();
    await settle(fixture);

    expect(sent).toEqual([{ counterAccountsEnabled: true, prospectsEnabled: false }]);
    expect(box(fixture, 'prospects-enabled').checked).toBe(false);
    expect(text(fixture)).toContain('Modifié par Léa Martin');
  });

  it('un refus rend la case à l’état servi et dit pourquoi', async () => {
    const { fixture } = await mount(WRITE, true);
    box(fixture, 'counter-accounts-enabled').click();
    await settle(fixture);

    expect(box(fixture, 'counter-accounts-enabled').checked).toBe(true);
    expect(text(fixture)).toContain("Le réglage n'a pas pu être enregistré.");
  });

  it('explique ce que sont un compte au comptoir et un prospect', async () => {
    const { fixture } = await mount();
    const host = fixture.nativeElement as HTMLElement;
    for (const [name, help] of [
      ['counter-account', COUNTER_ACCOUNT_HELP],
      ['prospect', PROSPECT_HELP],
    ] as const) {
      const info = host.querySelector(`[data-${name}-help]`);
      expect(info?.querySelector('button')?.getAttribute('aria-label')).toBe(help.label);
      expect(info?.textContent).toContain(help.text);
    }
  });

  it('se fige sans le droit d’écriture', async () => {
    const { fixture } = await mount(['lfc_order_settings:read']);
    expect(box(fixture, 'counter-accounts-enabled').disabled).toBe(true);
  });
});
