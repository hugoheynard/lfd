import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  CounterFichePromotionAudienceValue,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { PromotionsService } from '../promotions.service';
import { CounterFicheAudienceCard } from './counter-fiche-audience-card';

const WRITE: readonly StaffPermission[] = ['b2b_pricing:read', 'b2b_pricing:write'];

async function mount(
  permissions: readonly StaffPermission[],
  options: { readonly refuse?: boolean; readonly fail?: boolean } = {},
): Promise<{
  fixture: ComponentFixture<CounterFicheAudienceCard>;
  sent: CounterFichePromotionAudienceValue[];
}> {
  const sent: CounterFichePromotionAudienceValue[] = [];
  let current: CounterFichePromotionAudienceValue = 'registered';
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CounterFicheAudienceCard],
    providers: [
      {
        provide: PromotionsService,
        useValue: {
          counterFicheAudience: () =>
            options.fail === true ? Promise.reject(new Error('500')) : Promise.resolve(current),
          changeCounterFicheAudience: (audience: CounterFichePromotionAudienceValue) => {
            sent.push(audience);
            if (options.refuse === true) {
              return Promise.reject(new Error('409'));
            }
            current = audience;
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
  const fixture = TestBed.createComponent(CounterFicheAudienceCard);
  await settle(fixture);
  return { fixture, sent };
}

async function settle(fixture: ComponentFixture<CounterFicheAudienceCard>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

function el(fixture: ComponentFixture<CounterFicheAudienceCard>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function cards(fixture: ComponentFixture<CounterFicheAudienceCard>): HTMLElement[] {
  return [...el(fixture).querySelectorAll<HTMLElement>('fold-choice-card')];
}

function saveButton(fixture: ComponentFixture<CounterFicheAudienceCard>): HTMLButtonElement | null {
  return el(fixture).querySelector<HTMLButtonElement>('[data-counter-fiche-audience-save]');
}

describe('CounterFicheAudienceCard', () => {
  it('montre les trois choix et la portée du réglage', async () => {
    const { fixture } = await mount(WRITE);
    const text = el(fixture).textContent ?? '';
    expect(text).toContain('Comme les inscrits');
    expect(text).toContain('Comme les invités');
    expect(text).toContain("Ni l'un ni l'autre");
    expect(text).toContain('sans compte client');
    expect(cards(fixture)).toHaveLength(3);
  });

  it("n'offre l'enregistrement qu'après un changement, et envoie le choix", async () => {
    const { fixture, sent } = await mount(WRITE);
    expect(saveButton(fixture)?.disabled).toBe(true);

    cards(fixture)[1]?.click();
    await settle(fixture);
    expect(saveButton(fixture)?.disabled).toBe(false);

    saveButton(fixture)?.click();
    await settle(fixture);
    expect(sent).toEqual(['guest']);
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('dit le refus et garde la carte', async () => {
    const { fixture } = await mount(WRITE, { refuse: true });
    cards(fixture)[2]?.click();
    await settle(fixture);
    saveButton(fixture)?.click();
    await settle(fixture);
    expect(el(fixture).querySelector('fold-callout')).not.toBeNull();
  });

  it("se lit seule sans le droit d'écriture", async () => {
    const { fixture } = await mount(['b2b_pricing:read']);
    expect(saveButton(fixture)).toBeNull();
    expect(cards(fixture)).toHaveLength(3);
  });

  it('dit un échec de chargement', async () => {
    const { fixture } = await mount(WRITE, { fail: true });
    expect(el(fixture).textContent).toContain('Impossible de charger le réglage');
  });
});
