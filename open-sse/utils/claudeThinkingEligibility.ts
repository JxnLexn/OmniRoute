import { getModelSpec } from "@/shared/constants/modelSpecs";

/** Strip a `<provider>/` prefix to get the bare model name for spec lookup. */
export function bareModelName(id: string): string {
  const slash = id.lastIndexOf("/");
  return slash >= 0 ? id.slice(slash + 1) : id;
}

/** Evaluate the bare model after each catalog has applied its own ID rules. */
export function isClaudeThinkingEligible(name: string, variant: "effort" | "no-think"): boolean {
  const spec = getModelSpec(name);
  if (!spec) return false;

  if (variant === "no-think") {
    if (spec.noThinkingAlias === true) return true;
    if (spec.noThinkingAlias === false) return false;
  }

  return (
    spec.supportsThinking === true &&
    (variant === "effort" || spec.rejectsThinkingDisabled !== true) &&
    /claude/i.test(name)
  );
}
