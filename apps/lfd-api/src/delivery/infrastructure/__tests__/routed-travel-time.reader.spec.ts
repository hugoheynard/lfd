import type { GeoPoint } from "../../domain/value-objects/geo-point.js";
import { type CostFn, DistanceMatrix } from "../../domain/ports/distance-matrix.js";
import { StraightLineDistanceMatrix } from "../../domain/ports/__tests__/road-routing-doubles.js";
import { DisabledDistanceMatrix } from "../disabled-road-routing.js";
import { RoutedTravelTimeReader } from "../routed-travel-time.reader.js";
import { ScriptedCallDeadline } from "../../../platform/cache-calls/__tests__/cache-call-doubles.js";
import { WallClock } from "../../../platform/time/wall-clock.js";
import { RoadRoutingUnavailableError } from "../../domain/errors/delivery-routing-errors.js";
import { runInTransaction } from "../../../platform/database/transaction.store.js";

/** Une matrice qui rend une durée fixe, en secondes. */
class FixedSecondsMatrix extends DistanceMatrix {
  constructor(private readonly secondsValue: number) {
    super();
  }

  build(_points: ReadonlyMap<string, GeoPoint>): Promise<CostFn> {
    return Promise.resolve({ meters: () => 0, seconds: () => this.secondsValue });
  }
}

class BrokenMatrix extends DistanceMatrix {
  build(): Promise<CostFn> {
    return Promise.reject(new RangeError("panne inattendue"));
  }
}

/** Un calculateur qui se réveille : sa réponse vient quand le test le décide. */
class SleepingMatrix extends DistanceMatrix {
  calls = 0;
  private settle: ((seconds: number | null) => void) | null = null;

  build(): Promise<CostFn> {
    this.calls += 1;
    return new Promise((resolve, reject) => {
      this.settle = (seconds) => {
        if (seconds === null) {
          reject(new RoadRoutingUnavailableError());
        } else {
          resolve({ meters: () => 0, seconds: () => seconds });
        }
      };
    });
  }

  answer(seconds: number | null): void {
    this.settle?.(seconds);
  }
}

/** Le mur, avancé à la main. */
class ManualWall extends WallClock {
  private ms = 0;

  elapsedNow(): Date {
    return new Date(this.ms);
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}

const readerOf = (
  matrix: DistanceMatrix,
  wall: WallClock = new ManualWall(),
  deadline = new ScriptedCallDeadline(),
): RoutedTravelTimeReader => new RoutedTravelTimeReader(matrix, wall, deadline);

const LAB = { lat: 45.45, lng: 6.98 };
const VILLAGE = { lat: 45.47, lng: 6.9 };

describe("RoutedTravelTimeReader — le trajet d'un transfert", () => {
  it("demande la route du départ vers le site, une seule matrice à deux points", async () => {
    const matrix = new StraightLineDistanceMatrix();
    const minutes = await readerOf(matrix).minutesBetween(LAB, VILLAGE);

    expect(matrix.requested).toHaveLength(1);
    expect([...(matrix.requested[0]?.values() ?? [])]).toEqual([LAB, VILLAGE]);
    expect(minutes).toBeGreaterThan(0);
  });

  it("arrondit à la minute supérieure : un départ requis ne se calcule pas en retard", async () => {
    await expect(readerOf(new FixedSecondsMatrix(1201)).minutesBetween(LAB, VILLAGE)).resolves.toBe(
      21,
    );
  });

  it("rend null, sans durée inventée, quand le calcul routier n'est pas branché", async () => {
    await expect(
      readerOf(new DisabledDistanceMatrix()).minutesBetween(LAB, VILLAGE),
    ).resolves.toBeNull();
  });

  it("laisse passer une panne d'une autre nature", async () => {
    await expect(readerOf(new BrokenMatrix()).minutesBetween(LAB, VILLAGE)).rejects.toThrow(
      RangeError,
    );
  });

  /**
   * Régression : l'arrêt du plan attendait le calculateur d'itinéraires sous
   * le verrou de la journée, et échouait (P2028) tant qu'il était en panne.
   */
  it("n'appelle jamais le calcul routier dans une transaction : rend le dernier trajet connu", async () => {
    const matrix = new StraightLineDistanceMatrix();
    const reader = readerOf(matrix);
    const outside = await reader.minutesBetween(LAB, VILLAGE);

    const inside = await runInTransaction({}, () => reader.minutesBetween(LAB, VILLAGE));

    expect(inside).toBe(outside);
    expect(matrix.requested).toHaveLength(1);
  });

  it("rend null dans une transaction quand ce trajet n'a jamais été calculé", async () => {
    const matrix = new StraightLineDistanceMatrix();
    const reader = readerOf(matrix);

    await expect(
      runInTransaction({}, () => reader.minutesBetween(LAB, VILLAGE)),
    ).resolves.toBeNull();
    expect(matrix.requested).toHaveLength(0);
  });

  it("un trajet déjà calculé ne rappelle pas le calcul routier", async () => {
    const matrix = new StraightLineDistanceMatrix();
    const reader = readerOf(matrix);
    const first = await reader.minutesBetween(LAB, VILLAGE);

    await expect(reader.minutesBetween(LAB, VILLAGE)).resolves.toBe(first);
    expect(matrix.requested).toHaveLength(1);
  });

  /** Régression : la fiche du fournil restait en chargement tant que la route ne répondait pas. */
  it("un calculateur endormi ne retient pas l'écran, et sa durée sert à la lecture suivante", async () => {
    const matrix = new SleepingMatrix();
    const deadline = new ScriptedCallDeadline();
    const reader = readerOf(matrix, new ManualWall(), deadline);
    deadline.late = true;
    await expect(reader.minutesBetween(LAB, VILLAGE)).resolves.toBeNull();

    deadline.late = false;
    const next = reader.minutesBetween(LAB, VILLAGE);
    matrix.answer(600);

    await expect(next).resolves.toBe(10);
    expect(matrix.calls).toBe(1);
  });

  it("après un échec, ne redemande qu'une minute plus tard", async () => {
    const matrix = new SleepingMatrix();
    const wall = new ManualWall();
    const reader = readerOf(matrix, wall);
    const failing = reader.minutesBetween(LAB, VILLAGE);
    matrix.answer(null);
    await expect(failing).resolves.toBeNull();

    await expect(reader.minutesBetween(LAB, VILLAGE)).resolves.toBeNull();
    expect(matrix.calls).toBe(1);

    wall.advance(60_000);
    const again = reader.minutesBetween(LAB, VILLAGE);
    matrix.answer(600);
    await expect(again).resolves.toBe(10);
    expect(matrix.calls).toBe(2);
  });
});
