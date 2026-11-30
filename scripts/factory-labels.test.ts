import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// GitHub rejects adding a label the repo doesn't have, which fails the factory run. The `labels`
// workflow creates the labels in labels.sh, so every label the workflows use has to be there.

const GITHUB = fileURLToPath(new URL("../.github/", import.meta.url));

/** The ways a workflow names a label: a `gh` flag, an event's label, and a lookup in a PR's labels. */
const USES = [
  /--(?:(?:add|remove)-)?label[ =]["']?([a-z][\w,-]*)/g,
  /label\.name == '([\w-]+)'/g,
  /index\("([\w-]+)"\)/g,
];

/** The labels `source` uses, sorted, each once. */
function labelsUsed(source: string): string[] {
  const names = USES.flatMap((pattern) =>
    [...source.matchAll(pattern)].flatMap((match) => match[1]?.split(",") ?? []),
  );
  return [...new Set(names)].toSorted();
}

/** The labels labels.sh creates. */
function labelsCreated(): string[] {
  const source = readFileSync(join(GITHUB, "factory/labels.sh"), "utf8");
  return [...source.matchAll(/^label ([\w-]+) /gm)].flatMap((match) => match[1] ?? []);
}

describe("labelsUsed", () => {
  it.each([
    ["an added label", 'gh pr edit "$PR" --add-label a-b', ["a-b"]],
    ["two flags", "gh pr edit 1 --add-label b --remove-label a", ["a", "b"]],
    ["a comma-separated list", 'gh pr edit 1 --add-label "a,b"', ["a", "b"]],
    ["a label on a new PR", "gh pr create --label=a", ["a"]],
    ["an event's label", "if: github.event.label.name == 'a'", ["a"]],
    ["a lookup in a PR's labels", `--jq '[.labels[].name] | index("a")'`, ["a"]],
    ["a label used twice, once", "--add-label a --remove-label a", ["a"]],
    ["no label in a variable", '--add-label "$LABEL"', []],
  ])("finds %s", (_, source, expected) => {
    expect(labelsUsed(source)).toEqual(expected);
  });
});

describe("factory labels", () => {
  const workflows = readdirSync(join(GITHUB, "workflows")).filter((name) => name.endsWith(".yml"));
  const used = (name: string) => labelsUsed(readFileSync(join(GITHUB, "workflows", name), "utf8"));

  it("finds the labels the fix task uses", () => {
    expect(used("fix.yml")).toEqual(["agent-fix-tried", "agent-working", "ready-for-human"]);
  });

  it.each(workflows)("%s uses only labels that labels.sh creates", (name) => {
    const created = labelsCreated();
    const missing = used(name).filter((label) => !created.includes(label));
    const problem =
      missing.length === 0
        ? ""
        : `${name} uses ${missing.join(", ")}, which .github/factory/labels.sh doesn't create, ` +
          "so the run would fail. Add a `label` line for each one there.";
    expect(problem).toBe("");
  });
});
