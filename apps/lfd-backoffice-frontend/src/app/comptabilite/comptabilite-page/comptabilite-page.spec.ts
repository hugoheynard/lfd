import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';

import { WorkspaceRailStore } from '../../shared/workspace-rail/workspace-rail.store';
import { BillingRhythmsService } from '../billing-rhythms.service';
import { LegalEntitiesService } from '../legal-entities.service';
import { ComptabilitePage } from './comptabilite-page';

@Component({ template: '' })
class Blank {}

/** Les entités dont la bande a demandé les rythmes. */
const asked: string[] = [];

let harness: RouterTestingHarness;

async function open(url: string): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: LegalEntitiesService,
        useValue: {
          list: () =>
            Promise.resolve([
              { id: 'old', archivedAt: '2026-01-01T00:00:00.000Z' },
              { id: 'le1', archivedAt: null },
              { id: 'le2', archivedAt: null },
            ]),
        },
      },
      {
        provide: BillingRhythmsService,
        useValue: {
          calendar: (entityId: string) => {
            asked.push(entityId);
            return Promise.reject(new Error('rythmes indisponibles'));
          },
        },
      },
      provideRouter([
        {
          path: 'comptabilite',
          component: ComptabilitePage,
          children: [
            { path: 'procedure-de-prelevement', component: Blank },
            { path: 'clotures', component: Blank },
            { path: 'blocages-prelevement', component: Blank },
          ],
        },
      ]),
    ],
  });
  harness = await RouterTestingHarness.create(url);
  await harness.fixture.whenStable();
  return harness.fixture.nativeElement as HTMLElement;
}

const selected = (page: HTMLElement): string | undefined =>
  page.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim();

describe('la page Comptabilité', () => {
  it('ouvre l’onglet de l’adresse, et n’a pas de menu secondaire', async () => {
    const page = await open('/comptabilite/blocages-prelevement');
    expect(selected(page)).toContain('Blocage des crédits');
    expect(TestBed.inject(WorkspaceRailStore).rail()).toBeNull();
  });

  it('un onglet choisi change l’adresse', async () => {
    const page = await open('/comptabilite/procedure-de-prelevement');
    const tabs = [...page.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs).toHaveLength(3);
    tabs[2]?.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/comptabilite/blocages-prelevement');
    expect(selected(page)).toContain('Blocage des crédits');
  });

  it('montre les rythmes de l’entité de l’adresse, sous l’onglet Prélèvement seulement', async () => {
    asked.length = 0;
    const page = await open('/comptabilite/procedure-de-prelevement?entite=le2');
    expect(page.querySelector('app-procedure-masthead')).not.toBeNull();
    expect(asked).toEqual(['le2']);

    await harness.navigateByUrl('/comptabilite/blocages-prelevement');
    await harness.fixture.whenStable();
    expect(page.querySelector('app-procedure-masthead')).toBeNull();
  });
});
