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

/** Le brouillon tel que le laisse le client précédent : Weezevent, de la liste. */
function mountKept(list: () => Promise<unknown>): ReturnType<typeof mount> {
  const spy = vi.fn(list);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: ThirdPartyAppsService, useValue: { list: spy } }],
  });
  const draft = new ParticularSettlementDraft();
  draft.mode.set('third_party_app');
  draft.appChoice.set('a1');
  draft.listedAppName.set('Weezevent');
  draft.reference.set('WZ-1');
  draft.nextCustomer();
  const fixture = TestBed.createComponent(ParticularSettlement);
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
  it('mode gardé du client précédent : relit la liste et garde l’application encore proposée', async () => {
    const { fixture, draft } = mountKept(() =>
      Promise.resolve([{ id: 'a1', name: 'Weezevent', archivedAt: null }]),
    );
    await fixture.whenStable();
    expect(draft.appChoice()).toBe('a1');
    expect(draft.listedAppName()).toBe('Weezevent');
  });

  it('application gardée archivée entre-temps : redevient « non désignée »', async () => {
    const { fixture, draft, list } = mountKept(() => Promise.resolve([]));
    await fixture.whenStable();
    expect(list).toHaveBeenCalledTimes(1);
    expect(draft.mode()).toBe('third_party_app');
    expect(draft.appChoice()).toBeNull();
    expect(draft.listedAppName()).toBeNull();
  });

  it('liste illisible : l’application gardée ne se vérifie plus, elle redevient « non désignée »', async () => {
    const { fixture, draft } = mountKept(() => Promise.reject(new Error('503')));
    await fixture.whenStable();
    expect(draft.appChoice()).toBeNull();
  });
});
