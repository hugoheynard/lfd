import type { ClientPlanner } from './client-planner.service';
import type { CellTotal } from './planner-cards';
import { isReady, quotePayload, routingAt, type PlannerCell } from './planner-grid';

/**
 * **Écrire une commande entière** : l'ouvrir d'abord si rien n'est
 * enregistré, puis `PUT` avec sa version (plan
 * `planificateur/plan-planificateur-de-commandes.md`, § 6.1). Une commande
 * sans mode ni heure s'enregistre aussi, sans acheminement (décidé par Hugo le
 * 2026-12-06) : elle survit au rechargement, et ne passera pas tant qu'ils ne
 * sont pas choisis. Rend la colonne et sa nouvelle version, ou `null` pour une
 * commande vide jamais ouverte.
 */
export async function writeColumn(
  planner: ClientPlanner,
  cell: PlannerCell,
  keepalive: boolean,
): Promise<{ readonly columnId: string; readonly version: number } | null> {
  const routing = isReady(cell) ? routingAt(cell.routing, cell.window) : null;
  let columnId = cell.columnId;
  let version = cell.version;
  if (columnId === null || version === null) {
    if (cell.lines.length === 0) {
      return null;
    }
    const opened = await planner.open({ day: cell.day, routing }, keepalive);
    columnId = opened.id;
    version = opened.version;
  }
  const lines = cell.lines.map((line) => ({ sku: line.sku, quantity: line.quantity }));
  const written = await planner.write(columnId, { version, routing, lines }, keepalive);
  return { columnId, version: written.version };
}

/** Le devis d'une commande, avec SON acheminement ; zéro sans ligne ni mode. */
export async function quoteTotal(planner: ClientPlanner, cell: PlannerCell): Promise<CellTotal> {
  if (cell.lines.length === 0 || !isReady(cell) || cell.origin === 'direct') {
    return 0;
  }
  try {
    return await planner.quote(quotePayload(cell, cell.routing, cell.window));
  } catch {
    return 'failed';
  }
}
