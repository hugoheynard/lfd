import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  ProductionDisplayPayload,
  ProductionDisplayView,
  ProductionDossierCopiesPayload,
  ProductionDossierCopyCounts,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { FALLBACK_COPIES } from '../dossier-parts';
import { ProductionSettingsService } from '../production-settings.service';
import { DossierCopiesCard } from './dossier-copies-card';

interface Wire {
  sent: ProductionDossierCopiesPayload[];
  toggled: ProductionDisplayPayload[];
  refuse: string | null;
  saved: number;
}

let wire: Wire;

async function boot(
  copies: ProductionDossierCopyCounts = FALLBACK_COPIES,
  canWrite = true,
  display: ProductionDisplayView = { showSubcategories: true },
): Promise<ComponentFixture<DossierCopiesCard>> {
  wire = { sent: [], toggled: [], refuse: null, saved: 0 };
  const gate = (): Promise<void> =>
    wire.refuse === null
      ? Promise.resolve()
      : Promise.reject(
          new HttpErrorResponse({ status: 400, error: { code: 'x', message: wire.refuse } }),
        );
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DossierCopiesCard],
    providers: [
      {
        provide: ProductionSettingsService,
        useValue: {
          saveDossierCopies: (payload: ProductionDossierCopiesPayload) => {
            wire.sent.push(payload);
            return gate();
          },
          saveDisplay: (payload: ProductionDisplayPayload) => {
            wire.toggled.push(payload);
            return gate();
          },
        } satisfies Partial<Record<keyof ProductionSettingsService, unknown>>,
      },
    ],
  });
  const fixture = TestBed.createComponent(DossierCopiesCard);
  fixture.componentRef.setInput('copies', copies);
  fixture.componentRef.setInput('display', display);
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentInstance.saved.subscribe(() => {
    wire.saved += 1;
  });
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<DossierCopiesCard>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

function type(
  fixture: ComponentFixture<DossierCopiesCard>,
  part: string,
  value: number | null,
): void {
  fixture.debugElement
    .query(By.css(`[data-copies="${part}"]`))
    .triggerEventHandler('valueChange', value);
}

function saveButton(fixture: ComponentFixture<DossierCopiesCard>): HTMLButtonElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector('[data-save-copies]');
}

describe('DossierCopiesCard', () => {
  it('montre les nombres servis, et n’enregistre rien tant qu’ils n’ont pas changé', async () => {
    const fixture = await boot();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '[data-copies="deliveryNotes"] input',
    );
    expect(input?.value).toBe('2');
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('trois BL : les sept nombres partent, puis le parent relit', async () => {
    const fixture = await boot();
    type(fixture, 'deliveryNotes', 3);
    await settle(fixture);
    saveButton(fixture)?.click();
    await settle(fixture);

    expect(wire.sent).toEqual([{ ...FALLBACK_COPIES, deliveryNotes: 3 }]);
    expect(wire.saved).toBe(1);
  });

  it('le tableau des retraits : pas de case à retirer, ses exemplaires partent', async () => {
    const fixture = await boot();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-part="pickupTable"]')).toBeNull();
    expect(el.querySelector('[data-fixed-part="pickupTable"]')?.textContent).toContain(
      'Tableau des retraits particuliers',
    );

    type(fixture, 'pickupTable', 2);
    await settle(fixture);
    saveButton(fixture)?.click();
    await settle(fixture);

    expect(wire.sent).toEqual([{ ...FALLBACK_COPIES, pickupTable: 2 }]);
  });

  it('un champ vidé bloque l’enregistrement', async () => {
    const fixture = await boot();
    type(fixture, 'orders', null);
    await settle(fixture);
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('dit le refus du serveur et garde la saisie', async () => {
    const fixture = await boot();
    wire.refuse = 'Le nombre d’exemplaires doit être un entier de 1 à 5.';
    type(fixture, 'orders', 2);
    await settle(fixture);
    saveButton(fixture)?.click();
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Le nombre d’exemplaires doit être un entier de 1 à 5.',
    );
    expect(wire.saved).toBe(0);
  });

  it('sans le droit d’écrire, pas de bouton', async () => {
    const fixture = await boot(FALLBACK_COPIES, false);
    expect(saveButton(fixture)).toBeNull();
  });

  const box = (fixture: ComponentFixture<DossierCopiesCard>, part: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      `[data-part="${part}"] input`,
    );
  const toggle = (
    fixture: ComponentFixture<DossierCopiesCard>,
    part: string,
    active: boolean,
  ): void =>
    fixture.debugElement
      .query(By.css(`[data-part="${part}"]`))
      .triggerEventHandler('checkedChange', active);

  it('retirer une partie part d’un geste, garde les autres retirées, sans les nombres', async () => {
    const fixture = await boot(FALLBACK_COPIES, true, {
      showSubcategories: true,
      dossierHiddenParts: ['deliveryNotes'],
    });
    expect(box(fixture, 'deliveryNotes')?.checked).toBe(false);
    expect(box(fixture, 'cover')?.checked).toBe(true);

    toggle(fixture, 'cover', false);
    await settle(fixture);

    expect(wire.toggled).toEqual([
      { showSubcategories: true, dossierHiddenParts: ['cover', 'deliveryNotes'] },
    ]);
    expect(wire.sent).toEqual([]);
  });

  it('les calendriers gardent leur réglage à eux', async () => {
    const fixture = await boot();
    toggle(fixture, 'calendar', false);
    await settle(fixture);
    expect(wire.toggled).toEqual([{ showSubcategories: true, dossierCalendar: false }]);
  });

  it('un refus se dit, et la case revient', async () => {
    const fixture = await boot();
    wire.refuse = 'Le dossier doit garder au moins une partie.';
    toggle(fixture, 'orders', false);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(wire.refuse);
    expect(box(fixture, 'orders')?.checked).toBe(true);
  });

  it('une relecture aux mêmes nombres garde la saisie en cours', async () => {
    const fixture = await boot();
    type(fixture, 'orders', 3);
    fixture.componentRef.setInput('copies', { ...FALLBACK_COPIES });
    await settle(fixture);
    expect(saveButton(fixture)?.disabled).toBe(false);
  });
});
