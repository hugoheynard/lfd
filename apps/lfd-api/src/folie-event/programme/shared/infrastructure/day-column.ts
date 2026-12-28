/** Un jour du calendrier ↔ une colonne `date`, que Prisma rend en minuit UTC. */
export function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function readDayColumn(value: Date): string {
  return value.toISOString().slice(0, "AAAA-MM-JJ".length);
}
