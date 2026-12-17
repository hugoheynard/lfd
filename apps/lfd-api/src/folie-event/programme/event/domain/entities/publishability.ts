import type { EventContent } from "./event-content.js";

/** Ce que l'événement ne sait pas de lui-même, relu au moment de publier. */
export interface PublicationConditions {
  readonly now: Date;
  readonly companyInService: boolean;
  /** Sans objet tant qu'aucun lieu n'est choisi. */
  readonly venueInService: boolean;
}

/**
 * Ce qui manque au contenu pour être en ligne, chaque manque dit comme un geste
 * à faire. Vide : rien ne manque. Se vérifie à la publication, **et** à chaque
 * écriture ensuite : un tarif gratuit publié ne devient pas payant après coup.
 */
export function missingContent({
  details,
  sessions,
  ticketTypes,
}: EventContent): readonly string[] {
  const paid = ticketTypes.filter((type) => type.priceCents > 0).map((type) => type.name.fr);
  return [
    ...(details.venueId === null ? ["choisissez un lieu"] : []),
    ...(sessions.length === 0 ? ["ajoutez une séance"] : []),
    ...(ticketTypes.length === 0 ? ["ajoutez un tarif"] : []),
    ...(details.posterUrl === null ? ["ajoutez une affiche"] : []),
    ...(paid.length === 0
      ? []
      : [
          `mettez à 0 € ${paid.map((name) => `« ${name} »`).join(", ")} (la vente payante n'est pas encore ouverte)`,
        ]),
  ];
}

/** Tout ce qui empêche de publier ou de reprendre **maintenant**. */
export function missingToPublish(
  content: EventContent,
  { now, companyInService, venueInService }: PublicationConditions,
): readonly string[] {
  const { details, sessions } = content;
  return [
    ...(companyInService
      ? []
      : ["copiez l'événement dans une société en service, la sienne est archivée"]),
    ...missingContent(content),
    ...(details.venueId === null || venueInService
      ? []
      : ["choisissez un lieu en service, le sien est archivé"]),
    ...(sessions.length === 0 || sessions.some((session) => session.startsAt > now)
      ? []
      : ["ajoutez une séance à venir, elles ont toutes commencé"]),
  ];
}
