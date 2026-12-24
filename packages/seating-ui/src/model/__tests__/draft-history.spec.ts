import { redone, startedAt, stepped, undone } from "../draft-history";

describe("annuler et rétablir", () => {
  it("revient geste par geste, et repart", () => {
    const history = stepped(stepped(startedAt("a"), "b", null), "c", null);
    expect(undone(history).present).toBe("b");
    expect(undone(undone(history)).present).toBe("a");
    expect(redone(undone(history)).present).toBe("c");
  });

  it("au bout, plus rien ne bouge", () => {
    const history = startedAt("a");
    expect(undone(history)).toBe(history);
    expect(redone(history)).toBe(history);
  });

  it("un nouveau geste oublie ce qu'on aurait pu rétablir", () => {
    const history = stepped(undone(stepped(startedAt("a"), "b", null)), "c", null);
    expect(history.future).toEqual([]);
    expect(undone(history).present).toBe("a");
  });

  it("un mot tapé s'annule d'un coup, deux champs en deux", () => {
    const typed = stepped(stepped(startedAt("a"), "ab", "name"), "abc", "name");
    expect(undone(typed).present).toBe("a");
    expect(undone(stepped(typed, "abc 12", "width")).present).toBe("abc");
  });

  it("garde les cent dernières étapes", () => {
    const history = Array.from({ length: 150 }).reduce<ReturnType<typeof startedAt<number>>>(
      (held, _, index) => stepped(held, index + 1, null),
      startedAt(0),
    );
    expect(history.past).toHaveLength(100);
    expect(history.past[0]).toBe(50);
  });
});
