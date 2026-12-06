import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  StaffNotificationsSummary,
  StaffNotificationView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { MyStaffNotificationsService } from '../my-staff-notifications.service';
import { StaffNotificationsService } from '../staff-notifications.service';
import { StaffNotificationsStore } from '../staff-notifications.store';
import type { VersionWatch } from '../../version/version-watcher';
import { VersionWatcher } from '../../version/version-watcher';

/** Les droits de la personne connectée, déjà lus. */
function permissionsOf(...held: readonly StaffPermission[]) {
  return {
    ensureLoaded: () => Promise.resolve(),
    can: (permission: StaffPermission) => held.includes(permission),
  } satisfies Pick<PermissionsStore, 'ensureLoaded' | 'can'>;
}

const NOTHING: StaffNotificationsSummary = { unread: 0, notifications: [] };

/** Le veilleur des versions, réduit à ce que la cloche lui confie. */
function watcherDouble() {
  const watches: VersionWatch[] = [];
  return {
    watches,
    double: { watch: (spec: VersionWatch) => void watches.push(spec) } satisfies Pick<
      VersionWatcher,
      'watch'
    >,
  };
}

describe('la cloche suit la porte des versions', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  function brancher() {
    const summary = vi.fn(async () => ({ notifications: [] }));
    const watcher = watcherDouble();
    TestBed.configureTestingModule({
      providers: [
        { provide: StaffNotificationsService, useValue: { summary } },
        { provide: MyStaffNotificationsService, useValue: { summary: async () => NOTHING } },
        { provide: PermissionsStore, useValue: permissionsOf('staff_notifications:read') },
        { provide: VersionWatcher, useValue: watcher.double },
      ],
    });
    TestBed.inject(StaffNotificationsStore);
    return { summary, watches: watcher.watches };
  }

  /**
   * Régression 2026-12-04 : chaque onglet relisait ses deux fils toutes les
   * minutes — quatre lectures de la table par onglet et par minute.
   */
  it('lit une fois à l’ouverture, puis seulement quand le numéro change', async () => {
    const { summary, watches } = brancher();
    await Promise.resolve();

    expect(summary).toHaveBeenCalledTimes(1);
    expect(watches.map((one) => one.subjects)).toEqual([['staff-notifications']]);

    await watches[0]?.reload();

    expect(summary).toHaveBeenCalledTimes(2);
  });
});

function notice(id: string, occurredAt: string): StaffNotificationView {
  return {
    id,
    kind: 'delivery.stop_decision',
    subject: `Sujet ${id}`,
    body: 'Une ligne.',
    link: '/livraison/a-decider',
    occurredAt,
    readAt: null,
    readBy: null,
    readByName: null,
  };
}

/**
 * Les deux fils de la cloche (`a-la-porte.md`, B5) : « mes
 * notifications » pour tout staff, le fil partagé seulement avec son droit.
 */
describe('la cloche, deux fils', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  function wire(held: readonly StaffPermission[]) {
    const calls: string[] = [];
    const shared = {
      summary: async (): Promise<StaffNotificationsSummary> => {
        calls.push('partagé');
        return { unread: 1, notifications: [notice('p1', '2030-03-12T08:00:00.000Z')] };
      },
      markRead: async (id: string) => {
        calls.push(`partagé lu ${id}`);
      },
      markAllRead: async () => {
        calls.push('partagé tout lu');
      },
    } satisfies Pick<StaffNotificationsService, 'summary' | 'markRead' | 'markAllRead'>;
    const mine = {
      summary: async (): Promise<StaffNotificationsSummary> => {
        calls.push('à moi');
        return { unread: 1, notifications: [notice('m1', '2030-03-12T09:00:00.000Z')] };
      },
      markRead: async (id: string) => {
        calls.push(`à moi lu ${id}`);
      },
      markAllRead: async () => {
        calls.push('à moi tout lu');
      },
    } satisfies Pick<MyStaffNotificationsService, 'summary' | 'markRead' | 'markAllRead'>;
    TestBed.configureTestingModule({
      providers: [
        { provide: StaffNotificationsService, useValue: shared },
        { provide: MyStaffNotificationsService, useValue: mine },
        { provide: PermissionsStore, useValue: permissionsOf(...held) },
        { provide: VersionWatcher, useValue: watcherDouble().double },
      ],
    });
    return { store: TestBed.inject(StaffNotificationsStore), calls };
  }

  it('🔴 sans `staff_notifications:read`, le fil partagé n’est jamais appelé — un livreur', async () => {
    const { store, calls } = wire(['delivery_driving:read']);
    await store.refresh();

    expect(calls).not.toContain('partagé');
    expect(store.items().map((item) => item.id)).toEqual(['m1']);
    store.markAllRead();
    expect(calls).not.toContain('partagé tout lu');
  });

  it('avec le droit, les deux fils en une liste, du plus récent au plus ancien', async () => {
    const { store } = wire(['staff_notifications:read']);
    await store.refresh();

    expect(store.items().map((item) => item.id)).toEqual(['m1', 'p1']);
    expect(store.unread()).toBe(2);
  });

  it('chaque notice se marque lue dans SON fil', async () => {
    const { store, calls } = wire(['staff_notifications:read']);
    await store.refresh();

    store.markRead('m1');
    store.markRead('p1');

    expect(calls).toContain('à moi lu m1');
    expect(calls).toContain('partagé lu p1');
    expect(store.unread()).toBe(0);
  });
});
