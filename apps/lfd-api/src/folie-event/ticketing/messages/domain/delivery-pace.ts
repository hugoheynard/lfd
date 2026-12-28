/** Un passage du cron toutes les cinq minutes (`container/worker.ts`). */
const PASSES_PER_HOUR = 12;

/** Le nombre d'e-mails qu'un passage demande au plus, tous messages confondus. */
export const MESSAGES_PER_PASS = 100;

/** Ce que l'écran annonce, pour que l'équipe sache si le message arrivera à temps. */
export const MESSAGES_PER_HOUR = MESSAGES_PER_PASS * PASSES_PER_HOUR;
