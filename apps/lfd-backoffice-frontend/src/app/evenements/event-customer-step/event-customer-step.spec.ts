import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  EventContactView,
  EventKind,
  EventOrderTermsView,
  SetEventContactPayload,
} from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { EventsService } from '../events.service';
import { EventCustomerStep } from './event-customer-step';

const TERMS: EventOrderTermsView = {
  companyId: 'cmp_1',
  companyName: 'Alpina',
  buyerUserId: 'u1',
  buyerName: 'Ana Roy',
  settlement: 'transfer',
  deposit: null,
};
const GUEST: EventContactView = { name: 'Mme Roy', phone: '0600000000', email: null };

let saved: SetEventContactPayload[];
let cleared: number;
let changed: number;

beforeEach(() => {
  saved = [];
  cleared = 0;
  changed = 0;
});

async function render(
  options: {
    terms?: EventOrderTermsView;
    contact?: EventContactView;
    kind?: EventKind;
    canWrite?: boolean;
    canErase?: boolean;
  } = {},
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      // Sans le droit du comptoir, le bloc « avec compte » n'appelle aucune route.
      { provide: PermissionsStore, useValue: { can: () => false } },
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      {
        provide: EventsService,
        useValue: {
          setContact: async (_id: string, payload: SetEventContactPayload) => {
            saved.push(payload);
          },
          clearContact: async () => {
            cleared += 1;
          },
        } satisfies Pick<EventsService, 'setContact' | 'clearContact'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventCustomerStep);
  fixture.componentRef.setInput('eventId', 'evt_1');
  fixture.componentRef.setInput('kind', options.kind ?? 'customer');
  fixture.componentRef.setInput('terms', options.terms ?? null);
  fixture.componentRef.setInput('contact', options.contact ?? null);
  fixture.componentRef.setInput('orderCount', 0);
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  fixture.componentRef.setInput('canErase', options.canErase ?? options.canWrite ?? true);
  fixture.componentInstance.changed.subscribe(() => {
    changed += 1;
  });
  const root = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  return {
    root,
    settle,
    guestMode: async (): Promise<void> => {
      const radios = [...root.querySelectorAll<HTMLElement>('[data-customer-mode] [role="radio"]')];
      radios.find((radio) => radio.textContent.includes('sans compte'))?.click();
      await settle();
    },
    name: async (value: string): Promise<void> => {
      const field = root.querySelector<HTMLInputElement>('[data-contact-name] input');
      if (field === null) throw new Error('champ absent');
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    },
    confirm: async (selector: string): Promise<string> => {
      const box = fixture.debugElement.query(By.css(selector))
        .componentInstance as FoldInlineConfirmComponent;
      const message = box.message() ?? '';
      box.confirmed.emit('');
      await settle();
      return message;
    },
  };
}

describe('EventCustomerStep', () => {
  it('enregistre un client sans compte avec son seul nom', async () => {
    const view = await render();
    await view.guestMode();
    expect(view.root.querySelector('[data-billed-outside]')?.textContent).toContain(
      'Facturé hors de l’application',
    );
    await view.name(' Mme Roy ');
    view.root.querySelector<HTMLElement>('[data-contact-save]')?.click();
    await view.settle();
    expect(saved).toEqual([{ name: 'Mme Roy', phone: null, email: null }]);
    expect(changed).toBe(1);
  });

  it('fait confirmer avant de remplacer un client avec compte', async () => {
    const view = await render({ terms: TERMS });
    await view.guestMode();
    await view.name('Mme Roy');
    expect(view.root.querySelector('[data-contact-save]')).toBeNull();
    expect(await view.confirm('[data-contact-replace]')).toContain('Alpina');
    expect(saved).toHaveLength(1);
  });

  it('s’ouvre sur le client sans compte enregistré, et l’efface après confirmation', async () => {
    const view = await render({ contact: GUEST });
    expect(view.root.querySelector('app-event-client-card')).toBeNull();
    const message = await view.confirm('[data-contact-clear]');
    expect(message).toContain('L’adresse des livraisons');
    expect(message).toContain('bons de commande déjà émis');
    expect(cleared).toBe(1);
  });

  it('deux clients enregistrés : demande lequel garder', async () => {
    const both = await render({ terms: TERMS, contact: GUEST });
    expect(both.root.querySelector('[data-both-customers]')?.textContent).toContain('Alpina');
    await both.confirm('[data-keep-account]');
    expect([cleared, saved.length]).toEqual([1, 0]);
    await both.confirm('[data-keep-contact]');
    expect(saved).toEqual([GUEST]);
  });

  it('interne : pas de client sans compte, et celui qui reste est à effacer', async () => {
    const view = await render({ kind: 'internal', contact: GUEST });
    expect(view.root.querySelector('[data-customer-mode], app-event-contact-card')).toBeNull();
    await view.confirm('[data-clear-contact]');
    expect(cleared).toBe(1);
  });

  it('archivé, les coordonnées s’effacent encore et rien d’autre ne change', async () => {
    const view = await render({ contact: GUEST, canWrite: false, canErase: true });
    expect(view.root.querySelector('input, [data-customer-mode]')).toBeNull();
    await view.confirm('[data-contact-clear]');
    expect(cleared).toBe(1);
  });

  it('en lecture seule, montre les coordonnées sans aucun geste', async () => {
    const view = await render({ contact: GUEST, canWrite: false });
    expect(view.root.querySelector('[data-contact-summary]')?.textContent).toContain('0600000000');
    expect(view.root.querySelector('button, input')).toBeNull();
  });
});
