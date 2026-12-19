import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/bifrost";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "bifrost",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
