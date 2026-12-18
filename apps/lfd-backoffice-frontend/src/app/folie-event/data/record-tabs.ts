import type { FolieEventRecordStatus } from '@lfd/backoffice-contracts';

/** Les deux onglets des lieux et des thèmes. */
export const RECORD_TABS: readonly {
  readonly key: FolieEventRecordStatus;
  readonly label: string;
}[] = [
  { key: 'active', label: 'En service' },
  { key: 'archived', label: 'Archivés' },
];
