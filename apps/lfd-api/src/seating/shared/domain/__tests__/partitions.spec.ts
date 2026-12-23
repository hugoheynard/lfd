import {
  InvalidPartitionError,
  PartitionNumberTakenError,
  TooManyPartitionsError,
} from "../layout-errors.js";
import { checkedPartitions, samePartitions, type Partition } from "../partitions.js";

const FLOOR = { widthCm: 1_000, lengthCm: 600 };
const partition = (over: Partial<Partition> = {}): Partition => ({
  number: 1,
  startXCm: 0,
  startYCm: 300,
  endXCm: 400,
  endYCm: 300,
  ...over,
});
const check = (...partitions: Partition[]) => checkedPartitions(partitions, FLOOR);

describe("les cloisons d'un espace", () => {
  it("vont d'un point à l'autre, jusqu'aux murs, en biais aussi", () => {
    expect(check(partition({ endXCm: 1_000, endYCm: 600 }))).toHaveLength(1);
    expect(() => check(partition({ endXCm: 1_001 }))).toThrow(InvalidPartitionError);
    expect(() => check(partition({ startYCm: -1 }))).toThrow(InvalidPartitionError);
    expect(() => check(partition({ endXCm: 400.5 }))).toThrow(InvalidPartitionError);
  });

  it("ont une longueur, un numéro à elles, et un nombre raisonnable", () => {
    expect(check(partition({ endXCm: 20 }))).toHaveLength(1);
    expect(() => check(partition({ endXCm: 19 }))).toThrow(InvalidPartitionError);
    expect(() => check(partition({ number: 0 }))).toThrow(InvalidPartitionError);
    expect(() => check(partition(), partition())).toThrow(PartitionNumberTakenError);
    const many = Array.from({ length: 61 }, (_, index) => partition({ number: index + 1 }));
    expect(() => check(...many)).toThrow(TooManyPartitionsError);
  });

  it("se comparent champ par champ", () => {
    expect(samePartitions([partition()], [partition()])).toBe(true);
    expect(samePartitions([partition()], [partition({ endYCm: 301 })])).toBe(false);
  });
});
