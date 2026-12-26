/**
 * modelPreserveVideoUrl.ts — preserveVideoUrl resolver for model-compat overrides.
 *
 * Extracted from models.ts to avoid growing the frozen file-size baseline.
 * Follows the same pattern as getModelPreserveOpenAIDeveloperRole.
 */

import { getProviderModels } from "@omniroute/open-sse/config/providerModels.ts";

import { getDbInstance } from "../core";
import {
  type CompatByProtocolMap,
  type ModelCompatProtocolKey,
  readCompatList,
  isCompatProtocolKey,
} from "./compat";

/** The model-compat override key for the preserveVideoUrl flag. */
const KEY = "preserveVideoUrl";

function getCustomModelRow(
  providerId: string,
  modelId: string
): Record<string, unknown> | undefined {
  const db = getDbInstance();
  const row = db
    .prepare("SELECT value FROM key_value WHERE namespace = 'modelCompatOverrides' AND key = ?")
    .get(`${providerId}::${modelId}`);
  if (!row) return undefined;
  try {
    const v = JSON.parse((row as { value: string }).value);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function videoPreference(
  model: Record<string, unknown>,
  protocol: ModelCompatProtocolKey | null
): boolean | undefined {
  if (protocol) {
    const override = (model.compatByProtocol as CompatByProtocolMap | undefined)?.[protocol];
    if (override && Object.prototype.hasOwnProperty.call(override, KEY))
      return Boolean(override[KEY]);
  }
  return Object.prototype.hasOwnProperty.call(model, KEY) ? Boolean(model[KEY]) : undefined;
}

/**
 * Get the explicit preserve-video-url preference for a provider/model.
 * `undefined` = unset → fall back to moonshot/kimi hardcoded behavior (caller decides).
 * `true` = keep video_url content parts in the translated request.
 * Per-protocol overrides live under `compatByProtocol[sourceFormat]`.
 */
export function getModelPreserveVideoUrl(
  providerId: string,
  modelId: string,
  sourceFormat?: string | null
): boolean | undefined {
  const m = getCustomModelRow(providerId, modelId);
  const protocol = sourceFormat && isCompatProtocolKey(sourceFormat) ? sourceFormat : null;

  // A custom row is authoritative even when it leaves this preference unset.
  if (m) return videoPreference(m, protocol);

  const override = readCompatList(providerId).find((entry) => entry.id === modelId);
  if (override) {
    const preference = videoPreference(override, protocol);
    if (preference !== undefined) return preference;
  }
  // A model whose static registry entry declares video input expects the
  // upstream's video content part. The OpenAI-format filter strips
  // `video_url` by default, which silently turns a video prompt into a
  // text-only one (MiniMax M4 through Command Code / OpenCode Go).
  const registryModel = getProviderModels(providerId).find((entry) => entry.id === modelId);
  if (registryModel?.supportsVideo === true) return true;
  return undefined;
}
