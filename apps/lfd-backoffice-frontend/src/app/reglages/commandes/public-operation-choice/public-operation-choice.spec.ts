import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { OrderOpeningView } from '@lfd/contracts';
import type { CommerceOperationView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { commerceOperation } from '../../../operations/commerce-operation.testing';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { PublicOperationChoice } from './public-operation-choice';
import { PublicOperationDialog } from './public-operation-dialog/public-operation-dialog';

const GALETTE = commerceOperation({
  key: 'galette-2027',
  name: { fr: 'Galette des rois' },
  state: 'open',
});
const PRO_ONLY = commerceOperation({ key: 'pro', name: { fr: 'Salon pro' }, audience: 'pro' });

const VIEW = { ordersOpenToB2b: true, ordersOpenToB2c: true } as OrderOpeningView;

interface Setup {
  readonly operationKey?: string | null;
  readonly ordersOpen?: boolean;
  readonly canWrite?: boolean;
  readonly granted?: readonly StaffPermission[];
  readonly list?: () => Promise<readonly CommerceOperationView[]>;
}

async function mount(setup: Setup = {}) {
  let reads = 0;
  const open = vi.fn(() => ({ closed: Promise.resolve(VIEW) }));
  const list = setup.list ?? (() => Promise.resolve([GALETTE, PRO_ONLY]));
  const granted = setup.granted ?? ['lfc_operations:read'];
  TestBed.configureTestingModule({
    imports: [PublicOperationChoice],
    providers: [
      { provide: FoldPanelHostService, useValue: { open } },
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
  const changed: OrderOpeningView[] = [];
  fixture.componentInstance.changed.subscribe((view) => changed.push(view));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, changed, open, reads: () => reads };
}

type Fixture = ComponentFixture<PublicOperationChoice>;
const host = (fixture: Fixture): HTMLElement => fixture.nativeElement as HTMLElement;
const textOf = (fixture: Fixture): string => host(fixture).textContent ?? '';

const editButton = (fixture: Fixture): HTMLButtonElement | null =>
  host(fixture).querySelector<HTMLButtonElement>('[data-edit-operation]');

describe('PublicOperationChoice', () => {
  it('dit ce qu’ils voient, et n’offre au dialogue que les opérations des particuliers', async () => {
    const { fixture, changed, open } = await mount();
    expect(textOf(fixture)).toContain('Tout le catalogue');

    editButton(fixture)?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(PublicOperationDialog, {
      data: { operations: [GALETTE], operationKey: null, ordersOpen: false },
    });
    expect(changed).toEqual([VIEW]);
  });

  it('dit que les particuliers ne voient plus rien quand l’opération est masquée', async () => {
    const { fixture } = await mount({
      operationKey: 'galette-2027',
      list: () => Promise.resolve([{ ...GALETTE, hidden: true }]),
    });
    expect(host(fixture).querySelector('[data-empty-shop]')?.textContent).toContain(
      'est masquée : les particuliers ne voient plus rien',
    );
    expect(editButton(fixture)).not.toBeNull();
  });

  it('sans le droit de lire les opérations, le dit, et laisse revenir au catalogue', async () => {
    const { fixture, reads } = await mount({ operationKey: 'galette-2027', granted: [] });
    expect(reads()).toBe(0);
    expect(host(fixture).querySelector('[data-operations-forbidden]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-empty-shop]')).toBeNull();
    expect(textOf(fixture)).toContain('Une opération, « galette-2027 »');
    expect(editButton(fixture)).not.toBeNull();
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

  it('dit qu’aucune opération ne vise les particuliers, sans geste', async () => {
    const { fixture } = await mount({ list: () => Promise.resolve([PRO_ONLY]) });
    expect(textOf(fixture)).toContain('Aucune opération en cours ou à venir');
    expect(editButton(fixture)).toBeNull();
  });

  it('sans le droit d’écrire, se lit seulement', async () => {
    const { fixture } = await mount({ operationKey: 'galette-2027', canWrite: false });
    expect(textOf(fixture)).toContain('Une opération, « Galette des rois »');
    expect(host(fixture).querySelector('button')).toBeNull();
  });
});
