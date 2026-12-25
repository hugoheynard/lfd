import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CommerceOperationView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldListboxComponent } from 'fold-ng';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { commerceOperation } from '../../../operations/commerce-operation.testing';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { PublicOperationChoice } from './public-operation-choice';

const GALETTE = commerceOperation({
  key: 'galette-2027',
  name: { fr: 'Galette des rois' },
  state: 'open',
});
const PRO_ONLY = commerceOperation({ key: 'pro', name: { fr: 'Salon pro' }, audience: 'pro' });

interface Setup {
  readonly operationKey?: string | null;
  readonly ordersOpen?: boolean;
  readonly canWrite?: boolean;
  readonly granted?: readonly StaffPermission[];
  readonly list?: () => Promise<readonly CommerceOperationView[]>;
}

async function mount(setup: Setup = {}) {
  let reads = 0;
  const list = setup.list ?? (() => Promise.resolve([GALETTE, PRO_ONLY]));
  const granted = setup.granted ?? ['lfc_operations:read'];
  TestBed.configureTestingModule({
    imports: [PublicOperationChoice],
    providers: [
      {
        provide: CommerceOperationsService,
        useValue: {
          list: () => {
            reads += 1;
            return list();
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => granted.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(PublicOperationChoice);
  fixture.componentRef.setInput('operationKey', setup.operationKey ?? null);
  fixture.componentRef.setInput('ordersOpen', setup.ordersOpen ?? false);
  fixture.componentRef.setInput('canWrite', setup.canWrite ?? true);
  const chosen: (string | null)[] = [];
  fixture.componentInstance.chosen.subscribe((key) => chosen.push(key));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, chosen, reads: () => reads };
}

type Fixture = ComponentFixture<PublicOperationChoice>;
const host = (fixture: Fixture): HTMLElement => fixture.nativeElement as HTMLElement;
const textOf = (fixture: Fixture): string => host(fixture).textContent ?? '';

function listbox(fixture: Fixture): FoldListboxComponent<string> {
  return fixture.debugElement.query(By.directive(FoldListboxComponent))
    .componentInstance as FoldListboxComponent<string>;
}

function saveButton(fixture: Fixture): HTMLButtonElement {
  const found = [...host(fixture).querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === 'Enregistrer',
  );
  if (found === undefined) {
    throw new Error('Pas de bouton « Enregistrer ».');
  }
  return found;
}

/** Choisit, ouvre la confirmation, et rend son bouton de confirmation. */
function propose(fixture: Fixture, value: string): HTMLButtonElement {
  listbox(fixture).selectionChange.emit(value);
  fixture.detectChanges();
  saveButton(fixture).click();
  fixture.detectChanges();
  const confirm = host(fixture).querySelector<HTMLButtonElement>('[role="group"] button');
  if (confirm === null) {
    throw new Error('Pas de confirmation ouverte.');
  }
  return confirm;
}

describe('PublicOperationChoice', () => {
  it('propose tout le catalogue et les seules opérations des particuliers', async () => {
    const { fixture } = await mount();
    expect(listbox(fixture).options()).toEqual([
      { value: '', label: 'Tout le catalogue' },
      { value: 'galette-2027', label: 'Une opération : Galette des rois' },
    ]);
    expect(textOf(fixture)).toContain('Ce qu’ils voient : tout le catalogue.');
    expect(textOf(fixture)).toContain('comme le cidre, doit être dans sa sélection');
    expect(saveButton(fixture).disabled).toBe(true);
  });

  it('dit l’effet avant de rendre l’opération choisie', async () => {
    const { fixture, chosen } = await mount();
    const confirm = propose(fixture, 'galette-2027');
    expect(textOf(fixture)).toContain('ne verront plus que l’opération « Galette des rois »');
    expect(chosen).toEqual([]);
    confirm.click();
    expect(chosen).toEqual(['galette-2027']);
  });

  it('revenir à tout le catalogue, commandes ouvertes : conseille de fermer d’abord', async () => {
    const { fixture, chosen } = await mount({ operationKey: 'galette-2027', ordersOpen: true });
    const confirm = propose(fixture, '');
    expect(textOf(fixture)).toContain('Tout le catalogue sera aussitôt en vente');
    expect(textOf(fixture)).toContain('fermez d’abord leurs commandes');
    confirm.click();
    expect(chosen).toEqual([null]);
  });

  it('dit que les particuliers ne voient plus rien quand l’opération est masquée', async () => {
    const { fixture } = await mount({
      operationKey: 'galette-2027',
      list: () => Promise.resolve([{ ...GALETTE, hidden: true }]),
    });
    expect(host(fixture).querySelector('[data-empty-shop]')?.textContent).toContain(
      'est masquée : les particuliers ne voient plus rien',
    );
    expect(listbox(fixture).options()).toHaveLength(1);
  });

  it('sans le droit de lire les opérations, le dit, et laisse revenir au catalogue', async () => {
    const { fixture, chosen, reads } = await mount({ operationKey: 'galette-2027', granted: [] });
    expect(reads()).toBe(0);
    expect(host(fixture).querySelector('[data-operations-forbidden]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-empty-shop]')).toBeNull();
    expect(textOf(fixture)).toContain('une opération, « galette-2027 »');
    propose(fixture, '').click();
    expect(chosen).toEqual([null]);
  });

  it('une panne ne passe pas pour une opération disparue, et se réessaie', async () => {
    const { fixture, reads } = await mount({
      operationKey: 'galette-2027',
      list: () => Promise.reject(new Error('réseau')),
    });
    expect(host(fixture).querySelector('[data-empty-shop]')).toBeNull();
    host(fixture).querySelector<HTMLButtonElement>('[data-operations-error] button')?.click();
    expect(reads()).toBe(2);
  });

  it('dit qu’aucune opération ne vise les particuliers', async () => {
    const { fixture } = await mount({ list: () => Promise.resolve([PRO_ONLY]) });
    expect(host(fixture).querySelector('[data-no-operation]')).not.toBeNull();
    expect(host(fixture).querySelector('fold-listbox')).toBeNull();
  });

  it('sans le droit d’écrire, se lit seulement', async () => {
    const { fixture } = await mount({ operationKey: 'galette-2027', canWrite: false });
    expect(textOf(fixture)).toContain('une opération, « Galette des rois »');
    expect(host(fixture).querySelector('fold-listbox, button')).toBeNull();
  });
});
