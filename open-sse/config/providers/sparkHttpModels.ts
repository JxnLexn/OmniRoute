import type { RegistryModel } from "./shared.ts";

export function buildSparkHttpModels(maxModels: RegistryModel[] = []): RegistryModel[] {
  return [
    { id: "4.0Ultra", name: "Spark 4.0 Ultra", contextLength: 32768 },
    ...maxModels,
    { id: "generalv3", name: "Spark Pro", contextLength: 8192 },
    { id: "pro-128k", name: "Spark Pro 128K", contextLength: 131072 },
    { id: "lite", name: "Spark Lite", contextLength: 4096 },
  ];
}
