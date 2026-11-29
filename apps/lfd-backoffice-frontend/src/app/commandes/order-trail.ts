import { COMPANY_ROLE_LABELS, type AdminOrderActorView, type AdminOrderView } from '@lfd/contracts';
import type { OrderEntryStep, OrderStaffTrail } from '@lfd/b2b-ui/order';

/**
 * « Marie Durand · Titulaire · Hôtel du Col, Annexe » : le nom, le rôle dans
 * l'espace, l'enseigne et le site. Ce qui manque se tait — jamais un nom ni un
 * rôle inventés.
 */
export function customerActorLine(
  actor: Extract<AdminOrderActorView, { kind: 'customer' }>,
): string | null {
  const place = [actor.enseigne, actor.site].filter((part): part is string => part !== null);
  const parts = [
    actor.name,
    actor.role === null ? null : COMPANY_ROLE_LABELS[actor.role],
    place.length === 0 ? null : place.join(', '),
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(' · ');
}

/** Le titre et la ligne d'un geste : « <verbe> par l'équipe / par le client ». */
function stepOf(verb: string, actor: AdminOrderActorView): OrderEntryStep {
  switch (actor.kind) {
    case 'staff':
      return { label: `${verb} par l’équipe`, detail: `par ${actor.name ?? 'l’équipe'}` };
    case 'customer':
      return { label: `${verb} par le client`, detail: customerActorLine(actor) };
    case 'automatic':
      return { label: `${verb} automatiquement`, detail: null };
  }
}

/**
 * Les modifications et l'annulation, pour l'avancement du détail. `null` sur
 * une vue qui ne porte pas la trace.
 */
export function staffTrailOf(order: Pick<AdminOrderView, 'trail'>): OrderStaffTrail | null {
  const trail = order.trail;
  if (trail === undefined) return null;
  return {
    revisions: trail.revisions
      .map((revision) => ({
        ...stepOf('Modifiée', revision.by),
        at: revision.at ?? '',
      }))
      .filter((revision) => revision.at !== ''),
    cancellation: trail.cancellation === null ? null : stepOf('Annulée', trail.cancellation.by),
  };
}
