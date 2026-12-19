import { getInstalledVersion, getLatestVersion, update } from "@/lib/services/installers/llmlingua";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "llmlingua",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
