import { AllergenListFollower } from "../allergen-list-follower.js";

/** Un double qui compte ses appels. */
export class RecordingListFollower extends AllergenListFollower {
  calls = 0;

  listChanged(): Promise<void> {
    this.calls += 1;
    return Promise.resolve();
  }
}
