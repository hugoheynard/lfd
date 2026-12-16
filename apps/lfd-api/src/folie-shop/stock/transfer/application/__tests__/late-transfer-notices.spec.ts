import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import { LateTransfers, type LateTransfer } from "../../domain/ports/late-transfers.js";
import { LateTransferNotices } from "../late-transfer-notices.js";

class SettableLateTransfers extends LateTransfers {
  readonly late: LateTransfer[] = [];
  readonly marks = new Set<string>();
  readonly asked: string[] = [];

  unnoticed(today: string): Promise<readonly LateTransfer[]> {
    this.asked.push(today);
    return Promise.resolve(this.late.filter((one) => !this.marks.has(markOf(one))));
  }

  markNoticed(transfer: LateTransfer): Promise<boolean> {
    const fresh = !this.marks.has(markOf(transfer));
    this.marks.add(markOf(transfer));
    return Promise.resolve(fresh);
  }
}

const markOf = ({ id, expectedArrivalOn }: LateTransfer): string => `${id}:${expectedArrivalOn}`;

class RecordingBell extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

const LATE: LateTransfer = {
  ...{ id: "t-1", reference: "TR-2000-0001", expectedArrivalOn: "2000-02-10" },
  ...{ originName: "Entrepôt de Lyon", destinationName: "Boutique Bellecour" },
};

function world(now: Date) {
  const late = new SettableLateTransfers();
  const bell = new RecordingBell();
  late.late.push(LATE);
  return { late, bell, notices: new LateTransferNotices(late, bell, new FixedClock(now)) };
}

describe("LateTransferNotices", () => {
  it("sonne une fois par transfert et par date prévue, chez ceux qui tiennent le stock", async () => {
    const { late, bell, notices } = world(new Date("2000-03-01T11:00:00.000Z"));
    expect(await notices.sweep()).toBe(1);
    expect(await notices.sweep()).toBe(0);
    late.late.splice(0, 1, { ...LATE, expectedArrivalOn: "2000-02-20" });
    expect(await notices.sweep()).toBe(1);
    expect(bell.notices).toHaveLength(2);
    expect(bell.notices[0]).toMatchObject({
      audience: "folie_shop_stock:write",
      link: "/folie-shop/stock/transferts/t-1",
      idempotencyKey: "notification:folie_shop.transfer_late:t-1:2000-02-10",
    });
    expect(bell.notices[0]?.body).toContain(
      "de Entrepôt de Lyon vers Boutique Bellecour, était prévu le 10/02/2000",
    );
  });

  it("demande les retards au jour de Paris, pas au jour UTC", async () => {
    const { late, notices } = world(new Date("2000-03-01T23:30:00.000Z"));
    await notices.sweep();
    expect(late.asked).toEqual(["2000-03-02"]);
  });
});
