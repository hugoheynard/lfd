import { Component, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { InitialCollectionMeansView } from '@lfd/backoffice-contracts';
import type { CollectionMeansName } from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { BillingModeChoice } from '../billing-mode-choice/billing-mode-choice';
import type { InitialBillingMode } from '../facturation/initial-billing-mode';
import { GrantAccountPanel } from './grant-account-panel';

/** Le choix du mode a sa propre suite : ici, il ne dit que ce qu'on lui fait dire. */
@Component({ selector: 'app-billing-mode-choice', template: '', inputs: ['companyId'] })
class ModeStub {
  readonly choiceChange = output<InitialBillingMode>();
}

const FREE: InitialCollectionMeansView = {
  requiresChoice: true,
  onAccount: false,
  chosen: [],
  choices: ['sepa_debit', 'bank_transfer', 'card_link'],
  toConfirm: false,
};

class FakeApi {
  readonly calls: string[] = [];
  grantFails = false;
  constructor(private readonly view: InitialCollectionMeansView) {}
  initialCollectionMeans(): Promise<InitialCollectionMeansView> {
    return Promise.resolve(this.view);
  }
  setInitialBillingMode(_id: string, payload: { mode: string }): Promise<void> {
    this.calls.push(`mode:${payload.mode}`);
    return Promise.resolve();
  }
  grantTerms(
    _id: string,
    terms: readonly string[],
    revision: number | null,
    means: CollectionMeansName | null,
  ): Promise<void> {
    this.calls.push(`grant:${terms.join()}:${String(revision)}:${String(means)}`);
    return this.grantFails ? Promise.reject(new Error('panne')) : Promise.resolve();
  }
  confirmCollectionMeans(_id: string, means: CollectionMeansName): Promise<void> {
    this.calls.push(`confirm:${means}`);
    return Promise.resolve();
  }
}

async function render(view: Partial<InitialCollectionMeansView> = {}, onAccount = false) {
  const api = new FakeApi({ ...FREE, ...view });
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [GrantAccountPanel],
    providers: [
      { provide: AdminCompaniesService, useValue: api },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
    ],
  });
  TestBed.overrideComponent(GrantAccountPanel, {
    remove: { imports: [BillingModeChoice] },
    add: { imports: [ModeStub] },
  });
  const fixture = TestBed.createComponent(GrantAccountPanel);
  fixture.componentRef.setInput('data', {
    companyId: 'c1',
    companyName: 'Le Bistrot',
    revision: 7,
    onAccount,
  });
  await fixture.whenStable();
  const panel = fixture.componentInstance;
  const host: HTMLElement = fixture.nativeElement;
  const pick = async (means: CollectionMeansName | null, mode: InitialBillingMode) => {
    panel['means'].set(means);
    panel['mode'].set(mode);
    await fixture.whenStable();
  };
  const submit = async (): Promise<void> => {
    host.querySelector<HTMLButtonElement>('[data-grant-submit]')?.click();
    await fixture.whenStable();
  };
  return { api, closed, host, panel, pick, submit };
}

const WEEKLY: InitialBillingMode = { kind: 'chosen', legalEntityId: 'le1', mode: 'weekly' };

describe('GrantAccountPanel', () => {
  it('ne coche rien, et dit ce qui manque tant que le bouton est éteint', async () => {
    const { host, panel, pick } = await render();

    expect(panel['means']()).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('[data-grant-submit]')?.disabled).toBe(true);
    expect(host.querySelector('[data-grant-blocker]')?.textContent).toContain(
      'Choisissez comment ce client règle.',
    );

    await pick('sepa_debit', { kind: 'missing' });
    expect(host.querySelector('[data-grant-blocker]')?.textContent).toContain(
      'Choisissez le mode de facturation.',
    );
  });

  it('enregistre le mode, puis l’accord avec son moyen', async () => {
    const { api, closed, pick, submit } = await render();
    await pick('bank_transfer', WEEKLY);
    await submit();

    expect(api.calls).toEqual(['mode:weekly', 'grant:monthly:7:bank_transfer']);
    expect(closed).toEqual([true]);
  });

  it('un accord refusé reste à l’écran, et un second essai ne repose pas le mode', async () => {
    const { api, closed, host, pick, submit } = await render();
    api.grantFails = true;
    await pick('bank_transfer', WEEKLY);
    await submit();

    expect(closed).toEqual([]);
    expect(host.querySelector('[data-grant-error]')?.textContent).toContain(
      'Le mode de facturation est enregistré, mais',
    );
    api.grantFails = false;
    await submit();
    expect(api.calls.filter((call) => call.startsWith('mode'))).toHaveLength(1);
    expect(closed).toEqual([true]);
  });

  it('pour un client déjà au compte, confirme sans réaccorder', async () => {
    const { api, pick, submit } = await render({ onAccount: true }, true);
    await pick('sepa_debit', { kind: 'missing' });
    await submit();
    expect(api.calls).toEqual(['confirm:sepa_debit']);
  });

  it('dit le dernier moyen sans le cocher, et pourquoi les autres manquent', async () => {
    const { host, panel } = await render({
      chosen: [{ legalEntityId: 'le1', means: 'bank_transfer' }],
      choices: ['bank_transfer'],
    });
    expect(host.querySelector('[data-grant-last]')?.textContent).toContain('Virement bancaire');
    expect(host.querySelector('[data-grant-restricted]')).not.toBeNull();
    expect(panel['means']()).toBeNull();
  });
});
