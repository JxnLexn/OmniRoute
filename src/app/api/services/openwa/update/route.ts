import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/openwa";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "openwa",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
