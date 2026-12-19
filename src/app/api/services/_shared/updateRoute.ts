import { createErrorResponse } from "@/lib/api/errorResponse";
import { getSupervisor } from "@/lib/services/registry";
import type { ServiceSupervisor } from "@/lib/services/ServiceSupervisor";
import { sanitizeErrorMessage } from "@omniroute/open-sse/utils/error";

interface ServiceUpdater {
  getInstalledVersion(): Promise<string | null>;
  getLatestVersion(): Promise<string | null>;
  update(): Promise<{ installedVersion: string }>;
}

export async function handleServiceUpdate(
  tool: string,
  { getInstalledVersion, getLatestVersion, update }: ServiceUpdater,
  getOrInitSupervisor: () => Promise<ServiceSupervisor>
): Promise<Response> {
  try {
    const [installed, latest] = await Promise.all([getInstalledVersion(), getLatestVersion()]);

    if (installed && latest && installed === latest) {
      return Response.json({ updated: false, installedVersion: installed, latestVersion: latest });
    }

    const sup = getSupervisor(tool);
    const wasRunning = sup?.getStatus().state === "running";

    if (wasRunning && sup) {
      await sup.stop();
    }

    const result = await update();

    if (wasRunning) {
      const freshSup = await getOrInitSupervisor();
      await freshSup.start().catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[Services] Could not restart ${tool} after update:`, msg);
      });
    }

    return Response.json({
      updated: true,
      oldVersion: installed ?? null,
      newVersion: result.installedVersion,
    });
  } catch (err) {
    const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err));
    return createErrorResponse({ status: 500, message: msg });
  }
}
