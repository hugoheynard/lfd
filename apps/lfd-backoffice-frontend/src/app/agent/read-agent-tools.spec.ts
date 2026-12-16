import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AgentReadsView } from '@lfd/backoffice-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { declareReadAgentTools } from './read-agent-tools';

interface RegisteredTool {
  readonly name: string;
  readonly execute: (args: Record<string, string | number>) => Promise<string>;
}

const DIRECTORY: AgentReadsView = {
  reads: [
    {
      path: '/admin/orders/:id',
      handler: 'O.detail',
      description: 'Une commande',
      permissions: [],
      filters: null,
    },
  ],
};

function arm() {
  const registered = new Map<string, RegisteredTool>();
  Object.defineProperty(document, 'modelContext', {
    configurable: true,
    writable: true,
    value: {
      registerTool: (tool: RegisteredTool): Promise<void> => {
        registered.set(tool.name, tool);
        return Promise.resolve();
      },
    },
  });
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  runInInjectionContext(TestBed.inject(Injector), () => declareReadAgentTools());
  const run = (name: string, args: Record<string, string | number>): Promise<string> => {
    const tool = registered.get(name);
    if (tool === undefined) throw new Error(`${name} n'est pas déclaré`);
    return tool.execute(args);
  };
  return { run, server: TestBed.inject(HttpTestingController) };
}

const endsWith = (path: string) => (request: { readonly url: string }) =>
  request.url.endsWith(path);

afterEach(() => {
  Reflect.deleteProperty(document, 'modelContext');
});

describe('les outils de lecture', () => {
  it('lit l’annuaire une fois, puis fait un GET sur l’adresse composée', async () => {
    const { run, server } = arm();
    const found = run('read_find', { query: 'orders' });
    server.expectOne(endsWith('/admin/agent-reads')).flush(DIRECTORY);
    expect(await found).toContain('/admin/orders/:id');

    const got = run('read_get', { path: '/admin/orders/:id', params: '{"id":"ord_1"}' });
    const request = await vi.waitFor(() => server.expectOne(endsWith('/admin/orders/ord_1')));
    expect(request.request.method).toBe('GET');
    request.flush({ reference: 'ORD-1' });

    expect(await got).toContain('ORD-1');
    server.verify();
  });

  it('rend un refus lisible, et relit l’annuaire après un échec', async () => {
    const { run, server } = arm();
    const failed = run('read_find', { query: 'orders' });
    server
      .expectOne(endsWith('/admin/agent-reads'))
      .flush({ message: 'Accès refusé.' }, { status: 403, statusText: 'Forbidden' });
    expect(await failed).toContain('403');

    const retried = run('read_find', { query: 'orders' });
    server.expectOne(endsWith('/admin/agent-reads')).flush(DIRECTORY);
    expect(await retried).toContain('/admin/orders/:id');
  });

  it('n’appelle rien pour une route hors de l’annuaire', async () => {
    const { run, server } = arm();
    const refused = run('read_get', { path: '/admin/inconnue' });
    server.expectOne(endsWith('/admin/agent-reads')).flush(DIRECTORY);

    expect(await refused).toContain('REFUSÉ');
    server.verify();
  });
});
