import type { AdminOrderTrailView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { entryStepOf } from './order-placed-by/order-placed-by';
import { customerActorLine, staffTrailOf } from './order-trail';

const CLIENT = {
  kind: 'customer' as const,
  name: 'Marie Durand',
  role: 'orders' as const,
  enseigne: 'Hôtel du Col',
  site: 'Annexe',
};

const TRAIL: AdminOrderTrailView = {
  placedBy: CLIENT,
  revisions: [
    { at: '2026-11-20T09:00:00.000Z', by: CLIENT },
    { at: '2026-11-21T10:00:00.000Z', by: { kind: 'staff', name: 'Hugo Martin' } },
  ],
  cancellation: { at: '2026-11-22T08:00:00.000Z', by: { ...CLIENT, site: null } },
};

describe('l’avancement nomme qui a fait chaque geste', () => {
  it('un client se dit par son nom, son rôle, son enseigne et son site', () => {
    expect(customerActorLine(CLIENT)).toBe('Marie Durand · Commandes · Hôtel du Col, Annexe');
  });

  it('ce qui manque se tait : ni nom ni rôle inventés', () => {
    expect(customerActorLine({ ...CLIENT, name: null, role: null, site: null })).toBe(
      'Hôtel du Col',
    );
    expect(
      customerActorLine({ ...CLIENT, name: null, role: null, enseigne: null, site: null }),
    ).toBeNull();
  });

  it('la prise par le client le nomme sous « Prise par le client »', () => {
    const step = entryStepOf({
      placedByStaffId: null,
      entryOrigin: null,
      placedBy: {
        customer: {
          userId: 'u1',
          firstName: 'Marie',
          lastName: 'Durand',
          email: 'm@col.fr',
          phone: null,
        },
        company: null,
        staffName: null,
      },
      trail: TRAIL,
    });
    expect(step).toEqual({
      label: 'Prise par le client',
      detail: 'Marie Durand · Commandes · Hôtel du Col, Annexe',
    });
  });

  it('chaque modification et l’annulation disent l’équipe ou le client', () => {
    expect(staffTrailOf({ trail: TRAIL })).toEqual({
      revisions: [
        {
          label: 'Modifiée par le client',
          detail: 'Marie Durand · Commandes · Hôtel du Col, Annexe',
          at: '2026-11-20T09:00:00.000Z',
        },
        {
          label: 'Modifiée par l’équipe',
          detail: 'par Hugo Martin',
          at: '2026-11-21T10:00:00.000Z',
        },
      ],
      cancellation: {
        label: 'Annulée par le client',
        detail: 'Marie Durand · Commandes · Hôtel du Col',
      },
    });
  });

  it('une annulation automatique ne nomme personne', () => {
    const trail = { ...TRAIL, cancellation: { at: null, by: { kind: 'automatic' as const } } };
    expect(staffTrailOf({ trail })?.cancellation).toEqual({
      label: 'Annulée automatiquement',
      detail: null,
    });
  });
});
