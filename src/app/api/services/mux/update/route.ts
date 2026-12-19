import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/mux";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "mux",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
