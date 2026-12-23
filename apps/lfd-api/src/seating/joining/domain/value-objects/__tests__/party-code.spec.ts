import { readPartyCode } from "../party-code.js";

describe("un code tapé", () => {
  it.each(["ABCD2345", " abcd 2345 ", "abcd-2345"])("lit « %s »", (typed) => {
    expect(readPartyCode(typed)).toBe("ABCD2345");
  });

  it.each(["", "ABCD234", "ABCD23456", "ABCD234O", "ABCD234!"])("ne lit pas « %s »", (typed) => {
    expect(readPartyCode(typed)).toBeNull();
  });
});
