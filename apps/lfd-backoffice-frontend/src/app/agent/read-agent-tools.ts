import { declareExperimentalWebMcpTool, inject } from '@angular/core';
import type { AgentReadView } from '@lfd/backoffice-contracts';

import { agentReadRequest } from './agent-read-request';
import { answerText, DEFAULT_ITEMS, foundText } from './agent-read-text';
import { AgentReadsService } from './agent-reads.service';
import { said } from './agent-tool-text';

/** Les noms de la trousse, dans l'ordre où la page les affiche. */
export const READ_AGENT_TOOLS = ['read_find', 'read_get'] as const;

/**
 * **Lire tout le back-office** (`documentation/ops/lecture-par-l-agent.md`) :
 * l'un trouve la lecture, l'autre la fait.
 *
 * 🔴 Aucun n'écrit, et ce n'est pas une consigne : `read_get` n'a pas de
 * paramètre de méthode, et n'atteint que les routes de l'annuaire que l'API
 * sert, d'où les `GET` qui écrivent sont exclus.
 */
export function declareReadAgentTools(): readonly string[] {
  const reads = inject(AgentReadsService);
  let known: Promise<readonly AgentReadView[]> | null = null;
  /** Lu une fois par page ouverte ; un échec se retente à l'appel suivant. */
  const directory = (): Promise<readonly AgentReadView[]> => {
    known ??= reads.directory().catch((error: unknown) => {
      known = null;
      throw error;
    });
    return known;
  };

  void declareExperimentalWebMcpTool({
    name: 'read_find',
    description:
      'Cherche une lecture du back-office : rend celles dont la description ou le chemin porte TOUS les mots de `query` (en français : facture, prélèvement, tournée ; ou en anglais comme les chemins : orders, invoices), avec ce que chacune rend, leurs paramètres et leurs filtres. À appeler avant read_get. Lecture seule.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
      additionalProperties: false,
    },
    execute: (args) =>
      said('Recherche d’une lecture', async () => foundText(await directory(), args.query)),
  });

  void declareExperimentalWebMcpTool({
    name: 'read_get',
    description:
      'Fait une lecture rendue par read_find. `path` : le chemin TEL QUEL, avec ses `:id`. `params` : un objet JSON en texte, paramètres du chemin et filtres ensemble, ex. {"id":"ord_1","limit":20}. `fields` : les champs à garder, séparés par des virgules, ex. items.reference,total ; une liste se traverse sans indice. `items` : éléments gardés par liste, 50 par défaut. Une liste coupée est annoncée en première ligne. Lecture seule.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        params: { type: 'string' },
        fields: { type: 'string' },
        items: { type: 'number' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    execute: (args) =>
      said(`Lecture de ${args.path}`, async () => {
        const request = agentReadRequest(await directory(), args.path, paramsOf(args.params));
        const answer = await reads.read(request.url, request.filters);
        return answerText(answer, {
          fields: (args.fields ?? '')
            .split(',')
            .map((field) => field.trim())
            .filter((field) => field !== ''),
          items: Math.max(1, Math.round(args.items ?? DEFAULT_ITEMS)),
        });
      }),
  });

  return READ_AGENT_TOOLS;
}

/** Les paramètres arrivent en texte JSON : un objet, ou rien. */
function paramsOf(raw: string | undefined): Readonly<Record<string, unknown>> {
  if (raw === undefined || raw.trim() === '') {
    return {};
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('`params` doit être un objet JSON, ex. {"id":"ord_1"}.');
  }
  return Object.fromEntries(Object.entries(parsed));
}
