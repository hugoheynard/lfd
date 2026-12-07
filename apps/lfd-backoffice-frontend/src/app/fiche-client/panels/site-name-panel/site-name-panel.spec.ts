import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { UpdateIdentityPayload } from '@lfd/contracts';
import { FoldInputComponent, FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { STALE_SHEET_CODE } from '../../../comptes-clients/sheet-revision';
import { NotifyService } from '../../../notify.service';
import { SiteNamePanel } from './site-name-panel';

interface Wire {
  readonly sent: { companyId: string; payload: UpdateIdentityPayload; revision: number | null }[];
  refuse: HttpErrorResponse | null;
  readonly closed: unknown[];
  readonly notified: string[];
}

function boot(): { fixture: ComponentFixture<SiteNamePanel>; wire: Wire } {
  const wire: Wire = { sent: [], refuse: null, closed: [], notified: [] };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: new FoldPanelRef<unknown>(1, (r) => wire.closed.push(r)) },
      {
        provide: NotifyService,
        useValue: { success: (message: string) => wire.notified.push(message) },
      },
      {
        provide: AdminCompaniesService,
        useValue: {
          updateIdentity: (
            companyId: string,
            payload: UpdateIdentityPayload,
            revision: number | null,
          ) => {
            wire.sent.push({ companyId, payload, revision });
            return wire.refuse === null ? Promise.resolve() : Promise.reject(wire.refuse);
          },
        } satisfies Partial<Record<keyof AdminCompaniesService, unknown>>,
      },
    ],
  });
  const fixture = TestBed.createComponent(SiteNamePanel);
  fixture.componentRef.setInput('data', {
    companyId: 'site_1',
    enseigne: 'ISERA',
    vatNumber: '',
    raisonSociale: '',
    formeJuridique: '',
    siret: '',
    siren: '',
    revision: 7,
  });
  fixture.detectChanges();
  return { fixture, wire };
}

function host(fixture: ComponentFixture<SiteNamePanel>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function input(fixture: ComponentFixture<SiteNamePanel>): FoldInputComponent {
  return fixture.debugElement.query(By.directive(FoldInputComponent))
    .componentInstance as FoldInputComponent;
}

function type(fixture: ComponentFixture<SiteNamePanel>, value: string): void {
  input(fixture).value.set(value);
  fixture.detectChanges();
}

function saveButton(fixture: ComponentFixture<SiteNamePanel>): HTMLButtonElement {
  const buttons = host(fixture).querySelectorAll<HTMLButtonElement>('fold-panel-footer button');
  return buttons.item(buttons.length - 1);
}

async function settle(fixture: ComponentFixture<SiteNamePanel>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('SiteNamePanel', () => {
  it('s’ouvre sur le nom actuel du site', () => {
    const { fixture } = boot();
    expect(input(fixture).value()).toBe('ISERA');
  });

  it('n’enregistre ni un nom inchangé, ni un nom vide', () => {
    const { fixture } = boot();
    expect(saveButton(fixture).disabled).toBe(true);
    type(fixture, '   ');
    expect(saveButton(fixture).disabled).toBe(true);
    type(fixture, 'ISERA ');
    expect(saveButton(fixture).disabled).toBe(true);
    type(fixture, 'ISARA');
    expect(saveButton(fixture).disabled).toBe(false);
  });

  it('n’envoie que l’enseigne changée, avec la révision lue', async () => {
    const { fixture, wire } = boot();
    type(fixture, ' ISARA ');
    saveButton(fixture).click();
    await settle(fixture);
    expect(wire.sent).toEqual([
      {
        companyId: 'site_1',
        payload: {
          enseigne: 'ISARA',
          vatNumber: '',
          raisonSociale: '',
          formeJuridique: '',
          siret: '',
          siren: '',
        },
        revision: 7,
      },
    ]);
    expect(wire.notified).toEqual(['Nom du site mis à jour.']);
    expect(wire.closed).toEqual([true]);
  });

  it('une fiche périmée garde le panneau ouvert et propose de la relire', async () => {
    const { fixture, wire } = boot();
    wire.refuse = new HttpErrorResponse({ status: 409, error: { code: STALE_SHEET_CODE } });
    type(fixture, 'ISARA');
    saveButton(fixture).click();
    await settle(fixture);
    expect(host(fixture).querySelector('[data-stale]')).not.toBeNull();
    expect(wire.closed).toEqual([]);
    expect(saveButton(fixture).textContent).toContain('Relire la fiche');
  });

  it('un refus se lit dans le panneau, qui reste ouvert', async () => {
    const { fixture, wire } = boot();
    wire.refuse = new HttpErrorResponse({ status: 400, error: { message: 'Nom refusé.' } });
    type(fixture, 'ISARA');
    saveButton(fixture).click();
    await settle(fixture);
    expect(host(fixture).querySelector('[data-refusal]')?.textContent).toContain('Nom refusé.');
    expect(wire.closed).toEqual([]);
  });
});
