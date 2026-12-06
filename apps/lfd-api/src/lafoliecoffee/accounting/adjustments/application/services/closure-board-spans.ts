/**
 * Les deux noms sous lesquels le tableau des clôtures paraît dans une trace
 * Sentry : sa lecture en base, et son calcul en mémoire (`closureBoard`). Le
 * calcul ne fait aucune requête : sans son span, il n'est qu'un trou entre
 * deux requêtes. Toutes les lectures du tableau (le jour, le mois, la vue par
 * clôture, la fiche d'un payeur) portent les deux mêmes noms, pour qu'un
 * écran de Sentry les compare d'une route à l'autre.
 */
export const BOARD_READ = { op: "db.read", name: "pointage.board.read" } as const;

/** Le calcul du tableau : chiffrage de chaque facture de chaque clôture lue. */
export const BOARD_COMPUTE = { op: "function", name: "pointage.board.compute" } as const;
