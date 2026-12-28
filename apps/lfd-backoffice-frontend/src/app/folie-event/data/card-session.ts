import type { FolieEventEventStatus, FolieEventWeekSessionView } from '@lfd/backoffice-contracts';

/** Ce que la carte d'une soirée montre, au calendrier comme dans la liste des événements. */
export type CardSession = Omit<
  FolieEventWeekSessionView,
  'status' | 'clashes' | 'spaceFit' | 'featured'
> & {
  readonly status: FolieEventEventStatus;
  /** Absent : la liste ne compare pas les soirées entre elles. */
  readonly clashes?: boolean;
  readonly spaceFit?: FolieEventWeekSessionView['spaceFit'];
};
