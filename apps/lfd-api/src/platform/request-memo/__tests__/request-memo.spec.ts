import { EventEmitter } from "node:events";

import { CommitQueue, runInTransaction } from "../../database/transaction.store.js";
import { MemoScope } from "../request-memo.js";
import { runInRequestMemoWindow } from "../request-memo-window.js";

/**
 * La mémoire de requête : une question lue une fois par réponse HTTP, jamais
 * dans une transaction, ni après une écriture ou une validation de la requête.
 */
function inResponse<T>(work: (response: EventEmitter) => Promise<T>): Promise<T> {
  const response = new EventEmitter();
  let result: Promise<T> | undefined;
  runInRequestMemoWindow(response, () => {
    result = work(response);
  });
  if (result === undefined) {
    throw new Error("la fenêtre n'a pas exécuté le travail");
  }
  return result;
}

function counting(): { readonly calls: () => number; readonly load: () => Promise<string> } {
  let calls = 0;
  return {
    calls: () => calls,
    load: () => {
      calls += 1;
      return Promise.resolve(`lecture ${String(calls)}`);
    },
  };
}

describe("MemoScope", () => {
  it("la même question, dans la même réponse : une seule lecture, même en parallèle", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    const answers = await inResponse(() =>
      Promise.all([scope.read("k", 0, source.load), scope.read("k", 0, source.load)]),
    );
    expect(source.calls()).toBe(1);
    expect(answers).toEqual(["lecture 1", "lecture 1"]);
  });

  it("deux clés : deux lectures", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await inResponse(() =>
      Promise.all([scope.read("a", 0, source.load), scope.read("b", 0, source.load)]),
    );
    expect(source.calls()).toBe(2);
  });

  it("hors d'une réponse : rien n'est gardé", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await scope.read("k", 0, source.load);
    await scope.read("k", 0, source.load);
    expect(source.calls()).toBe(2);
  });

  it("la réponse partie : la fenêtre est fermée, rien n'est gardé", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await inResponse(async (response) => {
      await scope.read("k", 0, source.load);
      response.emit("close");
      await scope.read("k", 0, source.load);
    });
    expect(source.calls()).toBe(2);
  });

  it("sans signal d'écriture : rien n'est gardé", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await inResponse(async () => {
      await scope.read("k", null, source.load);
      await scope.read("k", null, source.load);
    });
    expect(source.calls()).toBe(2);
  });

  it("une écriture entre deux questions : la seconde relit", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await inResponse(async () => {
      await scope.read("k", 0, source.load);
      await scope.read("k", 2, source.load);
    });
    expect(source.calls()).toBe(2);
  });

  it("dans une transaction : rien n'est servi ni gardé", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await inResponse(() =>
      runInTransaction({}, async () => {
        await scope.read("k", 0, source.load);
        await scope.read("k", 0, source.load);
      }),
    );
    expect(source.calls()).toBe(2);
  });

  it("une validation entre deux questions : la seconde relit", async () => {
    const scope = new MemoScope<string>("test");
    const source = counting();
    await inResponse(async () => {
      await scope.read("k", 0, source.load);
      new CommitQueue().flush();
      await scope.read("k", 0, source.load);
    });
    expect(source.calls()).toBe(2);
  });

  it("une lecture rejetée n'est pas gardée", async () => {
    const scope = new MemoScope<string>("test");
    let calls = 0;
    const load = (): Promise<string> => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("panne")) : Promise.resolve("ok");
    };
    await inResponse(async () => {
      await expect(scope.read("k", 0, load)).rejects.toThrow("panne");
      await expect(scope.read("k", 0, load)).resolves.toBe("ok");
    });
    expect(calls).toBe(2);
  });
});
