import { listPlugins, getPluginByName, updatePluginConfig, type PluginRow } from "../db/plugins";
import { validatePluginConfig, type ConfigField } from "./manifest";

export function listPluginMetadata(status?: PluginRow["status"]) {
  return listPlugins(status).map((p) => ({
    name: p.name,
    version: p.version,
    description: p.description,
    status: p.status,
    enabled: p.enabled === 1,
    hooks: JSON.parse(p.hooks || "[]"),
    permissions: JSON.parse(p.permissions || "[]"),
    installedAt: p.installedAt,
    activatedAt: p.activatedAt,
  }));
}

export async function configurePlugin(args: { name: string; config?: Record<string, unknown> }) {
  const plugin = getPluginByName(args.name);
  if (!plugin) return { success: false, error: `Plugin '${args.name}' not found` };

  if (args.config) {
    const current = JSON.parse(plugin.config || "{}");
    const merged = { ...current, ...args.config };

    // Validate merged config against configSchema if the plugin declares one
    const rawSchema = JSON.parse(plugin.configSchema || "{}") as Record<string, ConfigField>;
    if (Object.keys(rawSchema).length > 0) {
      const validation = validatePluginConfig(merged, rawSchema);
      if (!validation.valid) {
        // Return a generic message — do NOT leak raw field-level detail externally
        return {
          success: false,
          error: "Config validation failed: one or more values are invalid",
        };
      }
    }

    updatePluginConfig(args.name, merged);
    return { success: true, config: merged };
  }

  return {
    config: JSON.parse(plugin.config || "{}"),
    configSchema: JSON.parse(plugin.configSchema || "{}"),
  };
}

export async function getPluginExecutionMetrics(args: { name?: string; limit?: number }) {
  const { getPluginAnalytics, getPluginAnalyticsSummary } = await import("../db/plugins");
  const limit = args.limit || 20;
  if (args.name) {
    const rows = getPluginAnalytics(args.name).slice(0, limit);
    return { metrics: rows };
  }
  // No name filter: return all plugins' summaries
  const allPlugins = listPlugins();
  const metrics = allPlugins.slice(0, limit).map((p) => getPluginAnalyticsSummary(p.name));
  return { metrics };
}
