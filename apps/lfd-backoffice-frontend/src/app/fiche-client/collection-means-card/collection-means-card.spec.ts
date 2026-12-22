import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { InitialCollectionMeansView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import {
  CollectionMeansChoice,
  type ShownCollectionMeans,
} from '../collection-means-choice/collection-means-choice';
import { CollectionMeansCard } from './collection-means-card';

/** Le geste de la comptabilité a sa propre suite. */
@Component({ selector: 'app-collection-means-choice', template: '' })
class ChoiceStub {
  readonly companyId = input.required<string>();
  readonly onAccount = input<boolean | null>(null);
  readonly shownChange = output<ShownCollectionMeans | null>();
  readonly saved = output<void>();
}

const NOTHING: InitialCollectionMeansView = {
  requiresChoice: true,
  onAccount: true,
  chosen: [],
  choices: ['sepa_debit'],
  toConfirm: true,
};

async function render(view: InitialCollectionMeansView | null, signed = false, accounting = true) {
  TestBed.configureTestingModule({
    imports: [CollectionMeansCard],
    providers: [{ provide: PermissionsStore, useValue: { can: () => accounting } }],
  });
  TestBed.overrideComponent(CollectionMeansCard, {
    remove: { imports: [CollectionMeansChoice] },
    add: { imports: [ChoiceStub] },
  });
  const fixture = TestBed.createComponent(CollectionMeansCard);
  fixture.componentRef.setInput('companyId', 'c1');
  fixture.componentRef.setInput('view', view);
  fixture.componentRef.setInput('signed', signed);
  const asked: string[] = [];
  fixture.componentInstance.choose.subscribe(() => asked.push('choose'));
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const buttons = () => [...host.querySelectorAll('button')].map((b) => b.textContent?.trim());
  return { fixture, host, asked, buttons };
}

describe('CollectionMeansCard', () => {
  it('non choisi : le dit, et n’offre que « Choisir le moyen »', async () => {
    const { host, asked, buttons } = await render(NOTHING);
    expect(host.querySelector('[data-means-state]')?.textContent).toBe('Moyen non choisi.');
    expect(buttons()).toEqual(['Choisir le moyen']);
    host.querySelector('button')?.click();
    expect(asked).toEqual(['choose']);
  });

  it('choisi : « Changer de moyen » déplie le geste, et « Fermer » le replie', async () => {
    const { fixture, host, buttons } = await render({
      ...NOTHING,
      toConfirm: false,
      chosen: [{ legalEntityId: 'le1', means: 'bank_transfer', effectiveAt: null }],
    });
    const gesture = host.querySelector<HTMLElement>('app-collection-means-choice');
    expect(host.textContent).toContain('Virement bancaire.');
    expect(gesture?.hidden).toBe(true);

    host.querySelector<HTMLButtonElement>('[data-means-change-open]')?.click();
    await fixture.whenStable();
    expect(gesture?.hidden).toBe(false);
    expect(buttons()).toEqual(['Fermer']);
  });

  it('programmé : dit sa date, pas un moyen déjà en vigueur', async () => {
    const { host } = await render({
      ...NOTHING,
      chosen: [
        { legalEntityId: 'le1', means: 'bank_transfer', effectiveAt: '2026-12-31T23:00:00.000Z' },
      ],
    });
    expect(host.querySelector('[data-means-state]')?.textContent).toContain(
      'Virement bancaire, à partir du 1er janvier 2027',
    );
  });

  it('un mandat signé vaut choix ; sans le droit, la comptabilité seule change', async () => {
    const { host, buttons } = await render(NOTHING, true, false);
    expect(host.textContent).toContain('Prélèvement SEPA, par son mandat signé');
    expect(buttons()).toEqual([]);
    expect(host.querySelector('[data-means-accounting-only]')).not.toBeNull();
  });

  it('charge sans rien affirmer, et une lecture échouée se relance', async () => {
    const { fixture, host } = await render(null);
    expect(host.querySelector('fold-loading')).not.toBeNull();
    expect(host.querySelector('[data-means-state]')).toBeNull();

    let retried = 0;
    fixture.componentInstance.retry.subscribe(() => (retried += 1));
    fixture.componentRef.setInput('failed', true);
    await fixture.whenStable();
    host.querySelector<HTMLButtonElement>('[data-means-retry]')?.click();
    expect(retried).toBe(1);
  });

  /** Régression : sans date d'effet dans la réponse, la carte restait « en chargement ». */
  it('une réponse sans date d’effet se lit comme un moyen en vigueur', async () => {
    const older = JSON.parse(
      '{"requiresChoice":true,"onAccount":true,"chosen":[{"legalEntityId":"le1","means":"sepa_debit"}],"choices":[],"toConfirm":false}',
    ) as InitialCollectionMeansView;
    const { host } = await render(older);
    expect(host.querySelector('[data-means-state]')?.textContent).toBe('Prélèvement SEPA.');
  });
});
