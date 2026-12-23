import { cardAccountsChannel } from "../ledger-channel.js";

describe("cardAccountsChannel — le compte qui a encaissé", () => {
  it.each([
    [["lfc-stripe"], "stripe_lfc"],
    [["lfc-caisse-epargne"], "ce_lfc"],
    [["lfc-stripe", "lfc-caisse-epargne"], "stripe_lfc+ce_lfc"],
    [["lfc-stripe", "lfc-stripe"], "stripe_lfc"],
    // Jamais sous l'abréviation d'un autre compte.
    [["compte-neuf"], "compte-neuf"],
    [[], ""],
  ])("%j s'écrit « %s »", (accounts, channel) => {
    expect(cardAccountsChannel(accounts)).toBe(channel);
  });
});
