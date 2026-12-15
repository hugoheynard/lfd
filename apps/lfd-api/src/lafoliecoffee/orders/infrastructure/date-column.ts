/**
 * Un jour → la valeur d'une colonne `@db.Date`. Ce n'est PAS un instant : la
 * colonne est un jour sans fuseau, que Prisma transporte à minuit UTC, et elle
 * n'est comparée qu'à d'autres jours (`lint:business-day` le distingue).
 */
export function dateColumnOf(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}
