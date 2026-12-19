/**
 * MCP Plugin Tools — 8 tools for plugin management.
 *
 * @module mcp-server/tools/pluginTools
 */

import { z } from "zod";
import { toSafeMcpErrorMessage } from "../errorMessage";
import {
  listPluginMetadata,
  configurePlugin,
  getPluginExecutionMetrics,
} from "../../../src/lib/plugins/pluginDataOperations";
import { pluginManager } from "../../../src/lib/plugins/manager";

export const pluginTools = [
  {
    name: "plugin_list",
    description: "List all installed plugins with their status, hooks, and metadata.",
    scopes: ["read:plugins"],
    inputSchema: z.object({
      status: z
        .enum(["installed", "active", "inactive", "error"])
        .optional()
        .describe("Filter by plugin status"),
    }),
    handler: async (args: { status?: string }) => {
      return { plugins: listPluginMetadata(args.status as any) };
    },
  },

  {
    name: "plugin_install",
    description: "Install a plugin from a local directory inside the plugin sources directory.",
    scopes: ["write:plugins"],
    inputSchema: z.object({
      path: z
        .string()
        .describe(
          "Absolute path to a plugin directory (containing plugin.json) inside the plugin sources directory"
        ),
    }),
    handler: async (args: { path: string }) => {
      // Same containment as POST /api/plugins: the source must resolve inside the
      // plugin sources directory (src/lib/plugins/installSource.ts).
      const plugin = await pluginManager.installFromLocalSource(args.path);
      return {
        success: true,
        plugin: {
          name: plugin.name,
          version: plugin.version,
          status: plugin.status,
        },
      };
    },
  },

  {
    name: "plugin_activate",
    description: "Activate an installed plugin (loads hooks into the request pipeline).",
    scopes: ["write:plugins"],
    inputSchema: z.object({
      name: z.string().describe("Plugin name (kebab-case)"),
    }),
    handler: async (args: { name: string }) => {
      try {
        await pluginManager.activate(args.name);
        return { success: true, message: `Plugin '${args.name}' activated` };
      } catch (err: unknown) {
        const msg = toSafeMcpErrorMessage(err);
        return { success: false, error: msg };
      }
    },
  },

  {
    name: "plugin_deactivate",
    description: "Deactivate an active plugin (unloads hooks from the request pipeline).",
    scopes: ["write:plugins"],
    inputSchema: z.object({
      name: z.string().describe("Plugin name (kebab-case)"),
    }),
    handler: async (args: { name: string }) => {
      try {
        await pluginManager.deactivate(args.name);
        return { success: true, message: `Plugin '${args.name}' deactivated` };
      } catch (err: unknown) {
        const msg = toSafeMcpErrorMessage(err);
        return { success: false, error: msg };
      }
    },
  },

  {
    name: "plugin_uninstall",
    description: "Uninstall a plugin (deactivates, removes files, removes from DB).",
    scopes: ["write:plugins"],
    inputSchema: z.object({
      name: z.string().describe("Plugin name (kebab-case)"),
    }),
    handler: async (args: { name: string }) => {
      try {
        await pluginManager.uninstall(args.name);
        return { success: true, message: `Plugin '${args.name}' uninstalled` };
      } catch (err: unknown) {
        const msg = toSafeMcpErrorMessage(err);
        return { success: false, error: msg };
      }
    },
  },

  {
    name: "plugin_configure",
    description: "Get or update a plugin's configuration.",
    scopes: ["write:plugins"],
    inputSchema: z.object({
      name: z.string().describe("Plugin name"),
      config: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("New config values to merge (omit to just read current config)"),
    }),
    handler: configurePlugin,
  },

  {
    name: "plugin_executions",
    description: "View plugin execution metrics (from plugin_analytics table).",
    scopes: ["read:plugins"],
    inputSchema: z.object({
      name: z.string().optional().describe("Filter by plugin name"),
      limit: z.number().min(1).max(100).default(20).describe("Max results to return"),
    }),
    handler: getPluginExecutionMetrics,
  },

  {
    name: "plugin_scan",
    description: "Scan the plugin directory for new plugins and sync with DB.",
    scopes: ["write:plugins"],
    inputSchema: z.object({}),
    handler: async () => {
      const result = await pluginManager.scan();
      return {
        discovered: result.discovered,
        errors: result.errors,
      };
    },
  },
];
