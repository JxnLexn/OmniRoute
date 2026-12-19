import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/singbox";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "singbox",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
