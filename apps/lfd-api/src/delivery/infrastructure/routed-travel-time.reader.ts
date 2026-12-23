import { Injectable, Logger } from "@nestjs/common";
import type { GpsPoint } from "@lfd/contracts";

import { RoadTravelTimeReader } from "../channels/commerce/road-travel-time.reader.js";
import { RoadRoutingUnavailableError } from "../domain/errors/delivery-routing-errors.js";
import { DistanceMatrix } from "../domain/ports/distance-matrix.js";
import { geoPoint } from "../domain/value-objects/geo-point.js";
import { CallDeadline } from "../../platform/cache-calls/call-deadline.js";
import { WallClock } from "../../platform/time/wall-clock.js";
import { isInsideTransaction } from "../../platform/database/transaction.store.js";

const FROM = "from";
const TO = "to";
const SECONDS_PER_MINUTE = 60;
/** Assez pour tous les sites servis par transfert ; au-delà, on repart de zéro. */
const KNOWN_TRIPS_LIMIT = 256;
/**
 * Ce qu'un écran attend un trajet jamais calculé. Un calculateur éveillé répond
 * en bien moins ; endormi ou en panne, il en prendrait jusqu'à quatre-vingt-dix.
 */
const ANSWER_WAIT_MS = 1_500;
/** Après un échec, le temps où l'on ne redemande pas : une panne ne se relance pas à chaque lecture. */
const FAILURE_PAUSE_MS = 60_000;

/**
 * Le trajet par la MÊME matrice que « Proposer » et « Chronométrer » : une
 * seule source de durées, aucune estimation d'une autre nature. Arrondi à la
 * minute SUPÉRIEURE — un départ requis ne se calcule pas en retard.
 *
 * 🔴 **Un écran n'attend jamais le réveil du calculateur.** La fiche du fournil
 * et le compte à rebours lisent ce trajet : attendre la route les bloquait plus
 * d'une minute quand le calculateur ne répondait pas. Un trajet déjà calculé est
 * servi sans réseau — deux sites ne bougent pas. Un trajet inconnu se calcule en
 * tâche de fond : l'appelant l'attend {@link ANSWER_WAIT_MS} au plus, puis reçoit
 * `null`, et la lecture suivante a la durée.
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

  constructor(
    private readonly matrix: DistanceMatrix,
    private readonly wall: WallClock,
    private readonly deadline: CallDeadline,
  ) {
    super();
  }

  /** Le dernier trajet calculé, par paire de coordonnées. Propre au processus. */
  private readonly known = new Map<string, number>();
  /** Les calculs en route : un seul par trajet, que tous les appelants partagent. */
  private readonly running = new Map<string, Promise<number | null>>();
  /** Quand le calculateur a échoué pour la dernière fois, en temps écoulé. */
  private failedAt: number | null = null;

  async minutesBetween(from: GpsPoint, to: GpsPoint): Promise<number | null> {
    const key = tripKey(from, to);
    const known = this.known.get(key);
    if (known !== undefined) {
      return known;
    }
    if (isInsideTransaction()) {
      this.logger.warn(
        "Trajet de transfert jamais calculé hors transaction : rendu inconnu, sans appeler le calcul routier.",
      );
      return null;
    }
    const running = this.running.get(key) ?? this.start(key, from, to);
    return running === null ? null : this.waitBriefly(running);
  }

  /** Lance le calcul, sauf s'il vient d'échouer. */
  private start(key: string, from: GpsPoint, to: GpsPoint): Promise<number | null> | null {
    if (
      this.failedAt !== null &&
      this.wall.elapsedNow().getTime() - this.failedAt < FAILURE_PAUSE_MS
    ) {
      return null;
    }
    const running = this.computed(from, to)
      .then((minutes) => {
        this.failedAt = minutes === null ? this.wall.elapsedNow().getTime() : null;
        if (minutes !== null) {
          this.remember(key, minutes);
        }
        return minutes;
      })
      .finally(() => this.running.delete(key));
    this.running.set(key, running);
    return running;
  }

  /**
   * La réponse si elle vient vite, `null` sinon — le calcul, lui, continue. Une
   * panne inattendue arrivée après coup n'a plus d'appelant : elle se journalise.
   */
  private async waitBriefly(running: Promise<number | null>): Promise<number | null> {
    const answer = await this.deadline.within(running, ANSWER_WAIT_MS);
    if (answer.kind === "in_time") {
      return answer.value;
    }
    running.catch((error: unknown) => {
      this.logger.error(
        "Trajet de transfert : panne inattendue du calcul routier.",
        error instanceof Error ? error.stack : String(error),
      );
    });
    return null;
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
