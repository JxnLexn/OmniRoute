import {
  getInstalledVersion,
  getLatestVersion,
  update,
} from "@/lib/services/installers/ninerouter";

import { handleServiceUpdate } from "../../_shared/updateRoute";
import { getOrInitSupervisor } from "../_lib";

export async function POST(): Promise<Response> {
  return handleServiceUpdate(
    "9router",
    { getInstalledVersion, getLatestVersion, update },
    getOrInitSupervisor
  );
}
