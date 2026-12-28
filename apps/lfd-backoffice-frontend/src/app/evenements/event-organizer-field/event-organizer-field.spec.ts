import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { EventOrganizerView, EventSupplierView } from '@lfd/backoffice-contracts';
import { FoldListboxComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { EventSuppliersService } from '../event-suppliers.service';
import { EventOrganizerField } from './event-organizer-field';

const LFC: EventSupplierView = {
  id: 'lfc',
  name: 'LFC',
  kind: 'workshop',
  account: null,
  archivedAt: null,
};
const RECORDED: EventOrganizerView = { id: 'lfc', name: 'LFC' };

async function render(
  list: () => Promise<readonly EventSupplierView[]>,
  options: { recorded?: EventOrganizerView; canWrite?: boolean } = {},
) {
  let reads = 0;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: EventSuppliersService,
        useValue: {
          list: () => {
            reads += 1;
            return list();
          },
        } satisfies Pick<EventSuppliersService, 'list'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventOrganizerField);
  const recorded = options.recorded ?? null;
  fixture.componentRef.setInput('value', recorded?.id ?? null);
  fixture.componentRef.setInput('recorded', recorded);
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, settle, field: fixture.componentInstance, reads: () => reads };
}

describe('EventOrganizerField', () => {
  it('choisit une entité, et la retire', async () => {
    const view = await render(async () => [LFC]);
    const box = view.fixture.debugElement.query(By.directive(FoldListboxComponent))
      .componentInstance as FoldListboxComponent<string>;
    expect(box.options()).toEqual([{ value: 'lfc', label: 'LFC' }]);
    box.value.set('lfc');
    await view.settle();
    expect(view.field.value()).toBe('lfc');
    view.root.querySelector<HTMLElement>('[aria-label="Retirer l’organisateur"]')?.click();
    await view.settle();
    expect(view.field.value()).toBeNull();
  });

  it('sans aucune entité, mène à leur page', async () => {
    const { root } = await render(async () => [{ ...LFC, archivedAt: '2026-12-01T10:00:00.000Z' }]);
    expect(root.querySelector('[data-no-organizer] a')?.getAttribute('href')).toBe(
      '/evenements/fournisseurs',
    );
    expect(root.querySelector('fold-listbox')).toBeNull();
  });

  it('une panne ne passe pas pour une liste vide, et se réessaie', async () => {
    let down = true;
    const view = await render(
      () => (down ? Promise.reject(new Error('panne')) : Promise.resolve([LFC])),
      { recorded: RECORDED },
    );
    expect(view.root.querySelector('[data-no-organizer]')).toBeNull();
    expect(view.root.querySelector('[data-organizer-recorded]')?.textContent).toContain('LFC');
    down = false;
    view.root.querySelector<HTMLElement>('[data-organizer-failed] button')?.click();
    await view.settle();
    expect(view.root.querySelector('[data-event-organizer]')).not.toBeNull();
  });

  it('en lecture seule, dit le nom sans lire la liste', async () => {
    const view = await render(async () => [LFC], { recorded: RECORDED, canWrite: false });
    expect(view.root.textContent).toContain('LFC');
    expect(view.root.querySelector('button')).toBeNull();
    expect(view.reads()).toBe(0);
  });
});
