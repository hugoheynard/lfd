import { Injectable, Logger } from "@nestjs/common";
import type { GpsPoint } from "@lfd/contracts";

import { RoadTravelTimeReader } from "../channels/commerce/road-travel-time.reader.js";
import { RoadRoutingUnavailableError } from "../domain/errors/delivery-routing-errors.js";
import { DistanceMatrix } from "../domain/ports/distance-matrix.js";
import { geoPoint } from "../domain/value-objects/geo-point.js";
import { isInsideTransaction } from "../../platform/database/transaction.store.js";

const FROM = "from";
const TO = "to";
const SECONDS_PER_MINUTE = 60;
/** Assez pour tous les sites servis par transfert ; au-delà, on repart de zéro. */
const KNOWN_TRIPS_LIMIT = 256;

/**
 * Le trajet par la MÊME matrice que « Proposer » et « Chronométrer » : une
 * seule source de durées, aucune estimation d'une autre nature. Arrondi à la
 * minute SUPÉRIEURE — un départ requis ne se calcule pas en retard.
 *
 * 🔴 **Dans une transaction, jamais de réseau** (décidé par Hugo le
 * 2026-12-01 : un problème de livraison ne bloque jamais l'arrêt de la
 * production). L'arrêt du plan lit les échéances par site sous le verrou de
 * la journée ; y attendre le calculateur d'itinéraires (jusqu'à 90 s de
 * réveil) faisait expirer la transaction, et l'arrêt échouait tant que le
 * calculateur était en panne. Dans une transaction, la durée rendue est la
 * dernière CALCULÉE pour ces mêmes coordonnées (les lectures du compte à
 * rebours et de la fiche d'atelier la tiennent à jour, hors transaction), ou
 * `null` : l'échéance passe alors « sans heure », le repli que les appelants
 * savent déjà traiter.
 */
@Injectable()
export class RoutedTravelTimeReader extends RoadTravelTimeReader {
  private readonly logger = new Logger("Trajet de transfert");

  constructor(private readonly matrix: DistanceMatrix) {
    super();
  }

  /** Le dernier trajet calculé, par paire de coordonnées. Propre au processus. */
  private readonly known = new Map<string, number>();

  async minutesBetween(from: GpsPoint, to: GpsPoint): Promise<number | null> {
    const key = tripKey(from, to);
    if (isInsideTransaction()) {
      const known = this.known.get(key);
      if (known === undefined) {
        this.logger.warn(
          "Trajet de transfert jamais calculé hors transaction : rendu inconnu, sans appeler le calcul routier.",
        );
        return null;
      }
      return known;
    }
    const minutes = await this.computed(from, to);
    if (minutes !== null) {
      this.remember(key, minutes);
    }
    return minutes;
  }

  private async computed(from: GpsPoint, to: GpsPoint): Promise<number | null> {
    const points = new Map([
      [FROM, geoPoint(from.lat, from.lng)],
      [TO, geoPoint(to.lat, to.lng)],
    ]);
    try {
      const cost = await this.matrix.build(points);
      return Math.ceil(cost.seconds(FROM, TO) / SECONDS_PER_MINUTE);
    } catch (error) {
      if (!(error instanceof RoadRoutingUnavailableError)) {
        throw error;
      }
      // Dit, pas avalé : l'échéance passe en « sans heure » et le journal dit pourquoi.
      this.logger.warn("Calcul routier indisponible : trajet de transfert inconnu.");
      return null;
    }
  }

  private remember(key: string, minutes: number): void {
    if (this.known.size >= KNOWN_TRIPS_LIMIT && !this.known.has(key)) {
      this.known.clear();
    }
    this.known.set(key, minutes);
  }
}

function tripKey(from: GpsPoint, to: GpsPoint): string {
  return `${from.lat},${from.lng}>${to.lat},${to.lng}`;
}
