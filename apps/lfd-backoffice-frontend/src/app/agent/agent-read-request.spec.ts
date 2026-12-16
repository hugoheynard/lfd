import type { AgentReadView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { agentReadRequest } from './agent-read-request';

const read = (path: string, filters: AgentReadView['filters'] = null): AgentReadView => ({
  path,
  handler: 'C.m',
  description: 'Une lecture',
  permissions: [],
  filters,
});
const DIRECTORY = [
  read('/admin/orders', { type: 'object', properties: { limit: { type: 'integer' } } }),
  read('/admin/orders/:id'),
];

describe('agentReadRequest', () => {
  it('compose le chemin depuis le gabarit, et laisse le reste en filtres', () => {
    expect(agentReadRequest(DIRECTORY, '/admin/orders/:id', { id: 'ord 1/2?x' })).toEqual({
      url: '/admin/orders/ord%201%2F2%3Fx',
      filters: {},
    });
    expect(agentReadRequest(DIRECTORY, '/admin/orders', { limit: 5 })).toEqual({
      url: '/admin/orders',
      filters: { limit: '5' },
    });
  });

  it('refuse une route absente de l’annuaire, même proche', () => {
    expect(() => agentReadRequest(DIRECTORY, '/admin/orders/ord_1', {})).toThrow('read_find');
    expect(() => agentReadRequest(DIRECTORY, '/admin/inconnue', {})).toThrow('read_find');
  });

  it.each(['', '.', '..'])('refuse l’identifiant « %s », qui viserait une autre route', (id) => {
    expect(() => agentReadRequest(DIRECTORY, '/admin/orders/:id', { id })).toThrow('obligatoire');
  });

  it('refuse un filtre sur une route qui n’en a pas', () => {
    expect(() => agentReadRequest(DIRECTORY, '/admin/orders/:id', { id: 'a', limit: 1 })).toThrow(
      'aucun filtre (reçu : limit)',
    );
  });

  it('refuse une valeur qui n’est ni texte, ni nombre, ni booléen', () => {
    expect(() => agentReadRequest(DIRECTORY, '/admin/orders', { limit: [1] })).toThrow('limit');
  });
});
