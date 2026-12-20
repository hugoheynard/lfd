import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { ProductionDisplayPayload, ProductionDisplayView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ProductionSettingsService } from '../production-settings.service';
import { DossierContentCard } from './dossier-content-card';

interface Wire {
  sent: ProductionDisplayPayload[];
  refuse: string | null;
  saved: number;
}

let wire: Wire;

async function boot(
  display: ProductionDisplayView,
  canWrite = true,
): Promise<ComponentFixture<DossierContentCard>> {
  wire = { sent: [], refuse: null, saved: 0 };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DossierContentCard],
    providers: [
      {
        provide: ProductionSettingsService,
        useValue: {
          saveDisplay: (payload: ProductionDisplayPayload) => {
            wire.sent.push(payload);
            return wire.refuse === null
              ? Promise.resolve()
              : Promise.reject(
                  new HttpErrorResponse({
                    status: 400,
                    error: { code: 'x', message: wire.refuse },
                  }),
                );
          },
        } satisfies Partial<Record<keyof ProductionSettingsService, unknown>>,
      },
    ],
  });
  const fixture = TestBed.createComponent(DossierContentCard);
  fixture.componentRef.setInput('display', display);
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentInstance.saved.subscribe(() => {
    wire.saved += 1;
  });
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<DossierContentCard>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

function check(
  fixture: ComponentFixture<DossierContentCard>,
  box: 'alphabetical' | 'delivery-procedure',
  value: boolean,
): void {
  fixture.debugElement
    .query(By.css(`[data-dossier-${box}]`))
    .triggerEventHandler('checkedChange', value);
}

function checked(fixture: ComponentFixture<DossierContentCard>, box: string): boolean | undefined {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    `[data-dossier-${box}] input`,
  )?.checked;
}

describe('DossierContentCard', () => {
  it('sans réglage servi : par quantité', async () => {
    const fixture = await boot({ showSubcategories: false });

    expect(checked(fixture, 'alphabetical')).toBe(false);
  });

  it('la case part d’un geste, seule, sans toucher aux sous-catégories', async () => {
    const fixture = await boot({ showSubcategories: true });

    check(fixture, 'alphabetical', true);
    await settle(fixture);
    expect(wire.sent).toEqual([{ showSubcategories: true, dossierLineOrder: 'alphabetical' }]);
    expect(wire.saved).toBe(1);
  });

  it('un refus se dit avec les mots du serveur, et la case revient', async () => {
    const fixture = await boot({ showSubcategories: false });
    wire.refuse = 'Réglage refusé.';

    check(fixture, 'alphabetical', true);
    await settle(fixture);

    expect(wire.saved).toBe(0);
    expect(checked(fixture, 'alphabetical')).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Réglage refusé.');
  });

  it('sans droit d’écriture, le geste ne part pas', async () => {
    const fixture = await boot({ showSubcategories: false }, false);

    check(fixture, 'alphabetical', true);
    await settle(fixture);

    expect(wire.sent).toEqual([]);
  });

  it('l’ordre des fiches part seul, et une valeur inconnue ne part pas', async () => {
    const fixture = await boot({ showSubcategories: true });
    const select = fixture.debugElement.query(By.css('[data-dossier-sheet-order]'));

    select.triggerEventHandler('valueChange', 'due_time_customer');
    await settle(fixture);
    select.triggerEventHandler('valueChange', 'price');
    await settle(fixture);

    expect(wire.sent).toEqual([
      { showSubcategories: true, dossierSheetOrder: 'due_time_customer' },
    ]);
  });

  it('le format des retraits particuliers part seul, et vaut « un bon » sans réglage', async () => {
    const fixture = await boot({ showSubcategories: false });
    const listbox = fixture.debugElement.query(By.css('[data-dossier-pickup-layout]'));
    expect(listbox.componentInstance.value()).toBe('sheets');

    listbox.triggerEventHandler('selectionChange', 'table');
    await settle(fixture);

    expect(wire.sent).toEqual([{ showSubcategories: false, dossierPublicPickupLayout: 'table' }]);
  });

  it('la procédure de livraison part seule, décochée sans réglage servi', async () => {
    const fixture = await boot({ showSubcategories: false });
    expect(checked(fixture, 'delivery-procedure')).toBe(false);

    check(fixture, 'delivery-procedure', true);
    await settle(fixture);

    expect(wire.sent).toEqual([{ showSubcategories: false, dossierDeliveryProcedure: true }]);
  });

  it('la procédure servie cochée se montre cochée', async () => {
    const fixture = await boot({ showSubcategories: false, dossierDeliveryProcedure: true });

    expect(checked(fixture, 'delivery-procedure')).toBe(true);
  });
});
