import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { click, layout, setup } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingSetups } from './seating-setups';

async function render(editable = true) {
  const api = {
    setups: vi.fn(async () => [
      setup({ tables: [layout(1), layout(2, { closedSeats: [1] })] }),
      setup({ id: 'setup_2', name: 'Ancienne', archived: true, version: 8 }),
    ]),
    moveSetup: vi.fn(async () => undefined),
  };
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provider, { provide: SeatingApi, useValue: api }],
  });
  const fixture = TestBed.createComponent(SeatingSetups);
  fixture.componentRef.setInput('venueId', 'v_1');
  fixture.componentRef.setInput('roomId', 'room_1');
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  const ready = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await ready();
  const root = fixture.nativeElement as HTMLElement;
  const showArchived = async () => {
    [...root.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((tab) => tab.textContent?.includes('Archivées'))
      ?.click();
    await ready();
  };
  return {
    fixture,
    list: fixture.componentInstance,
    root,
    api,
    notify,
    changed,
    ready,
    showArchived,
  };
}

describe('SeatingSetups', () => {
  it('montre celles en service, leurs tables et leurs places ouvertes', async () => {
    const { root, api } = await render();
    expect(api.setups).toHaveBeenCalledExactlyOnceWith('room_1');
    const cells = [...root.querySelectorAll('tbody th, tbody td')].map((cell) =>
      cell.textContent?.trim(),
    );
    expect(cells.slice(0, 3)).toEqual(['Dîner assis', '2', '7']);
    expect(root.textContent).not.toContain('Ancienne');
    expect(root.querySelector('[data-setup]')?.getAttribute('href')).toBe(
      '/folie-event/lieux/v_1/salles/room_1/mises-en-place/setup_1',
    );
  });

  it('dupliquer mène à une neuve qui part de celle-ci', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-duplicate]')?.getAttribute('href')).toBe(
      '/folie-event/lieux/v_1/salles/room_1/mises-en-place/nouvelle?copie=setup_1',
    );
  });

  it('archiver porte la version vue, relit la liste et prévient l’espace', async () => {
    const { root, api, notify, changed, ready } = await render();
    click(root, '[data-archive]');
    await ready();
    expect(api.moveSetup).toHaveBeenCalledExactlyOnceWith('setup_1', 'archive', 5);
    expect(api.setups).toHaveBeenCalledTimes(2);
    expect(notify.success).toHaveBeenCalledExactlyOnceWith('Mise en place archivée.');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('une archivée se remet en service ; un refus garde les mots du serveur', async () => {
    const { root, api, notify, ready, showArchived } = await render();
    await showArchived();
    expect(root.textContent).toContain('Ancienne');
    api.moveSetup.mockRejectedValueOnce(refusal('Elle a des tables hors de l’espace.'));
    click(root, '[data-restore]');
    await ready();
    expect(api.moveSetup).toHaveBeenCalledExactlyOnceWith('setup_2', 'restore', 8);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Elle a des tables hors de l’espace.',
    );
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('en lecture seule, on ouvre et rien d’autre', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-setup]')).not.toBeNull();
    expect(root.querySelector('[data-create], [data-duplicate], [data-archive]')).toBeNull();
  });

  it('un échec de chargement ne se lit pas comme « aucune mise en place »', async () => {
    const { list, root, api, ready } = await render();
    api.setups.mockRejectedValueOnce(new Error('réseau'));
    await list.load();
    await ready();
    expect(root.textContent).toContain('Impossible de charger les mises en place');
    expect(root.textContent).not.toContain('Aucune mise en place');
  });
});
