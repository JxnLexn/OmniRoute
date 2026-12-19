import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/cliproxy";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "cliproxy",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
