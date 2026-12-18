import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ThirdPartyAppsService } from '../../reglages/commandes/third-party-apps.service';
import { OTHER_APP_CHOICE, ParticularSettlementDraft } from '../particular-settlement-draft';
import { PAY_LINK_CHOICE, ParticularSettlement } from './particular-settlement';

function mount(list: () => Promise<unknown>): {
  fixture: ComponentFixture<ParticularSettlement>;
  draft: ParticularSettlementDraft;
  list: ReturnType<typeof vi.fn>;
} {
  const spy = vi.fn(list);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: ThirdPartyAppsService, useValue: { list: spy } }],
  });
  const fixture = TestBed.createComponent(ParticularSettlement);
  const draft = new ParticularSettlementDraft();
  fixture.componentRef.setInput('draft', draft);
  fixture.detectChanges();
  return { fixture, draft, list: spy };
}

const el = (f: ComponentFixture<ParticularSettlement>) => f.nativeElement as HTMLElement;

describe('ParticularSettlement — quatre cartes, la quatrième « bientôt »', () => {
  it('propose les quatre modes, le lien de paiement grisé', () => {
    const { fixture, list } = mount(() => Promise.resolve([]));
    const text = el(fixture).textContent ?? '';
    expect(text).toContain('Paiement boutique à la réception');
    expect(text).toContain('Prépaiement boutique');
    expect(text).toContain('Prépaiement application tierce');
    expect(text).toContain('Envoyer un lien de paiement');
    expect(text).toContain('Bientôt');
    // Rien n'est lu tant que l'application tierce n'est pas choisie.
    expect(list).not.toHaveBeenCalled();
  });

  it('ne prend jamais la carte du lien de paiement', () => {
    const { fixture, draft } = mount(() => Promise.resolve([]));
    fixture.componentInstance['onMode'](PAY_LINK_CHOICE);
    expect(draft.mode()).toBe('shop_till');
  });

  it('application tierce : lit la liste, propose « Autre », et demande la référence', async () => {
    const { fixture, draft, list } = mount(() =>
      Promise.resolve([{ id: 'a1', name: 'Uber Eats', archivedAt: null }]),
    );
    fixture.componentInstance['onMode']('third_party_app');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(list).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance['appOptions']().map((o) => o.label)).toEqual([
      'Uber Eats',
      'Autre…',
    ]);
    expect(el(fixture).querySelector('[data-reference]')).not.toBeNull();

    fixture.componentInstance['onApp']('a1');
    expect(draft.listedAppName()).toBe('Uber Eats');
    fixture.componentInstance['onApp'](OTHER_APP_CHOICE);
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-other-name]')).not.toBeNull();
  });

  it('liste illisible : le dit, et laisse « Autre » ouvert', async () => {
    const { fixture } = mount(() => Promise.reject(new Error('503')));
    fixture.componentInstance['onMode']('third_party_app');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-apps-error]')).not.toBeNull();
    expect(fixture.componentInstance['appOptions']().map((o) => o.value)).toEqual([
      OTHER_APP_CHOICE,
    ]);
  });
});
