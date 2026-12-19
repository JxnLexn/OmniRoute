import { captureHiddenModelSnapshot } from "../../../src/lib/db/hiddenModelSnapshot";
import { parseModel } from "../model.ts";
import type { HiddenModelsByProvider } from "./types.ts";

function isVisible(
  modelStr: string,
  providerId: string | null,
  getLookup: ReturnType<typeof captureHiddenModelSnapshot>
): boolean {
  const parsed = parseModel(modelStr);
  const hasExplicitProvider =
    providerId && providerId !== parsed.provider && providerId !== parsed.providerAlias;
  const rawModel = hasExplicitProvider ? modelStr : parsed.model || modelStr;
  const isHidden = getLookup();
  const effectiveProvider =
    providerId ||
    (parsed.providerAlias === "agy" ? "agy" : parsed.provider || parsed.providerAlias);
  return !isHidden(effectiveProvider, rawModel);
}

export function isComboModelVisible(
  modelStr: string,
  providerId: string | null = null,
  hiddenModelsByProvider?: HiddenModelsByProvider
): boolean {
  return isVisible(modelStr, providerId, captureHiddenModelSnapshot(hiddenModelsByProvider));
}

/** Share one hidden-model snapshot across all candidates of a recovery decision. */
export function createComboModelVisibility(
  hiddenModelsByProvider: HiddenModelsByProvider | undefined = undefined
): (model: string, provider: string) => boolean {
  const getLookup = captureHiddenModelSnapshot(hiddenModelsByProvider);
  return (model, provider) => isVisible(model, provider, getLookup);
}
