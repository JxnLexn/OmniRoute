import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/dario";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "dario",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
