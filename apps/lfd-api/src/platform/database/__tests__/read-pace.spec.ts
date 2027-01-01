import { readPace } from "../read-pace.js";
import { runInTransaction } from "../transaction.store.js";

/** Une lecture qui note son départ et sa fin. */
function reader(log: string[]) {
  return (name: string) => async (): Promise<string> => {
    log.push(`${name}:part`);
    await Promise.resolve();
    log.push(`${name}:finit`);
    return name;
  };
}

describe("le rythme des lectures", () => {
  it("hors transaction : toutes partent ensemble", async () => {
    const log: string[] = [];
    const read = reader(log);
    const start = readPace();
    await expect(Promise.all([start(read("a")), start(read("b"))])).resolves.toEqual(["a", "b"]);
    expect(log).toEqual(["a:part", "b:part", "a:finit", "b:finit"]);
  });

  it("dans une transaction : l'une après l'autre, sur la seule connexion", async () => {
    const log: string[] = [];
    const read = reader(log);
    await runInTransaction({}, () => {
      const start = readPace();
      return Promise.all([start(read("a")), start(read("b"))]);
    });
    expect(log).toEqual(["a:part", "a:finit", "b:part", "b:finit"]);
  });

  it("dans une transaction : un échec arrête la file et remonte", async () => {
    const log: string[] = [];
    const read = reader(log);
    const failing = runInTransaction({}, () => {
      const start = readPace();
      return Promise.all([start(() => Promise.reject(new Error("panne"))), start(read("b"))]);
    });
    await expect(failing).rejects.toThrow("panne");
    expect(log).toEqual([]);
  });
});
