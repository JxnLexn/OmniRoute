import { getHiddenModelsByProvider } from "./models";
import { createHiddenModelLookup } from "../hiddenModelLookup";

type HiddenModels = Parameters<typeof createHiddenModelLookup>[0];

// Only reuse normalized lookups for the exact same read-only map, never across DB reads.
const lookups = new WeakMap<HiddenModels, ReturnType<typeof createHiddenModelLookup>>();

/** Capture the rows now, but defer normalization until a candidate needs the lookup. */
export function captureHiddenModelSnapshot(
  hiddenModelsByProvider: HiddenModels = getHiddenModelsByProvider()
) {
  return function getLookup() {
    let isHidden = lookups.get(hiddenModelsByProvider);
    if (!isHidden) {
      isHidden = createHiddenModelLookup(hiddenModelsByProvider);
      lookups.set(hiddenModelsByProvider, isHidden);
    }
    return isHidden;
  };
}
