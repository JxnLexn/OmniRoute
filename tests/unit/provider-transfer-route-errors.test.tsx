// @vitest-environment node
import { expect, it, vi } from "vitest";

import { POST as exportAccounts } from "@/app/api/settings/transfer/export/route";
import { POST as importAccounts } from "@/app/api/settings/transfer/import/route";
import { POST as previewAccounts } from "@/app/api/settings/transfer/preview/route";

import {
  exportProviderTransferBundle,
  applyProviderTransfer,
  previewProviderTransfer,
} from "@/lib/transfer/providerTransfer";

vi.mock("@/lib/api/operatorCredential", () => ({
  CREDENTIAL_EXPORT_FORBIDDEN_MESSAGE: "Forbidden",
  requireOperatorCredential: async () => ({ ok: true }),
}));
vi.mock("@/lib/compliance/index", () => ({}));
vi.mock("@/shared/validation/helpers", () => ({
  validateBody: () => ({ success: true, data: {} }),
  isValidationFailure: () => false,
}));
vi.mock("@/lib/db/providers", () => ({
  ManagementPasswordAsCredentialError: class extends Error {},
}));
vi.mock("@/lib/transfer/sealedPayload", () => ({ SealedPayloadError: class extends Error {} }));
vi.mock("@/lib/transfer/providerTransfer", () => ({
  ProviderTransferInputError: class extends Error {},
  exportProviderTransferBundle: vi.fn(async () => {
    throw new Error("internal detail");
  }),
  applyProviderTransfer: vi.fn(async () => {
    throw { message: "internal detail" };
  }),
  previewProviderTransfer: vi.fn(async () => {
    throw "internal detail";
  }),
}));

it.each([
  {
    name: "export",
    handler: exportAccounts,
    service: exportProviderTransferBundle,
    message: "Failed to export the selected accounts",
  },
  {
    name: "import",
    handler: importAccounts,
    service: applyProviderTransfer,
    message: "Failed to import the transfer file",
  },
  {
    name: "preview",
    handler: previewAccounts,
    service: previewProviderTransfer,
    message: "Failed to read the transfer file",
  },
])(
  "returns the $name fallback without exposing unexpected failures",
  async ({ name, handler, service, message }) => {
    const response = await handler(
      new Request("http://localhost/api/settings/transfer/" + name, { method: "POST", body: "{}" })
    );
    expect(service).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(500);
    const body: unknown = await response.json();
    expect(body).toMatchObject({ error: { message, type: "server_error" } });
    expect(JSON.stringify(body)).not.toContain("internal detail");
  }
);
