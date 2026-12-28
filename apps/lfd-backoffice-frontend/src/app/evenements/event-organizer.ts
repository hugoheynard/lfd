import type { EventOrganizerView, EventSupplierView } from '@lfd/backoffice-contracts';

export interface OrganizerOption {
  readonly value: string;
  readonly label: string;
}

/**
 * Les entités qu'un événement peut nommer comme organisateur : celles en
 * activité, plus celle déjà enregistrée. Archivée depuis, elle reste choisie et
 * le dit ; absente de la liste, elle garde le nom que l'événement en donne.
 */
export function organizerOptions(
  suppliers: readonly EventSupplierView[],
  recorded: EventOrganizerView | null,
): readonly OrganizerOption[] {
  const active = suppliers
    .filter(({ archivedAt }) => archivedAt === null)
    .map(({ id, name }) => ({ value: id, label: name }));
  if (recorded === null || active.some(({ value }) => value === recorded.id)) {
    return active;
  }
  const archived = suppliers.some(({ id }) => id === recorded.id);
  return [
    ...active,
    { value: recorded.id, label: archived ? `${recorded.name} (archivée)` : recorded.name },
  ];
}
