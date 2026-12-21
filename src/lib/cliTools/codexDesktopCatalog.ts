import fs from "node:fs/promises";
import path from "node:path";
import { buildErrorBody } from "@omniroute/open-sse/utils/error";
import { getCliConfigPaths } from "@/shared/services/cliRuntime";
import { buildCodexModelCatalog, readCatalogChatModels } from "./codexModelCatalog";

export const getCodexDesktopTemplatePath = (codexDir: string) =>
  path.join(codexDir, "omniroute-catalog-template.json");

/** Convert the authorized OpenAI listing into a provider-specific Codex catalog. */
export async function codexDesktopCatalogResponse(response: Response) {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("cache-control", "private, no-store");
  try {
    const config = getCliConfigPaths("codex")?.config;
    if (typeof config !== "string") throw new TypeError("Missing Codex configuration path");
    const codexDir = path.dirname(config);
    const template: unknown = JSON.parse(
      await fs.readFile(getCodexDesktopTemplatePath(codexDir), "utf8")
    );
    const listing: unknown = await response.json();
    const models = readCatalogChatModels(
      listing !== null && typeof listing === "object" && "data" in listing ? listing : {}
    );
    const catalog = buildCodexModelCatalog(template, models);
    return Response.json(catalog, { headers });
  } catch {
    return Response.json(buildErrorBody(503, "Codex Desktop model catalog unavailable"), {
      status: 503,
      headers,
    });
  }
}
