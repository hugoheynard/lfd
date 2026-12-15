/** Une famille telle que l'écran l'envoie ; sans `id`, elle est neuve. */
export interface ActivityFamilyDraft {
  readonly id?: string | undefined;
  readonly label: string;
  readonly prefixes: readonly string[];
}

/** Remplace le catalogue entier par la liste de l'écran, dans son ordre. */
export class ReplaceActivityFamiliesCommand {
  constructor(readonly families: readonly ActivityFamilyDraft[]) {}
}
