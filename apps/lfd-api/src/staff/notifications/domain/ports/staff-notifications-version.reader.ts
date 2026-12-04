/**
 * Le numéro de toute la table des notifications : il change quand une
 * notification arrive, est lue ou sort. Une lecture, quelle que soit sa taille.
 */
export abstract class StaffNotificationsVersionReader {
  abstract versionOf(): Promise<number>;
}
