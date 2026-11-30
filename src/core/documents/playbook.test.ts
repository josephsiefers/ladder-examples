import { mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CLAUSE_TYPES } from "./clause-types";
import { createFirmDocuments } from "./firm";
import { MalformedPlaybookError } from "./playbook";

let root: string;

const playbookDir = () => join(root, "playbook", "nda");

async function writeEntry(clauseType: string, entry: unknown) {
  await writeFile(join(playbookDir(), `${clauseType}.json`), JSON.stringify(entry));
}

/** A valid entry for `clauseType`, with the thresholds its type needs. */
function validEntry(clauseType: string): Record<string, unknown> {
  const entry: Record<string, unknown> = {
    standardPosition: `Standard for ${clauseType}.`,
    fallbackPosition: `Fallback for ${clauseType}.`,
    limit: `Limit for ${clauseType}.`,
    required: true,
    standardWording: [`Wording for ${clauseType}.`],
  };
  if (clauseType === "term-and-survival") {
    entry.thresholds = { minimumMonths: { acceptable: 36, fallback: 24, deviates: 12 } };
  }
  if (clauseType === "governing-law-and-jurisdiction") {
    entry.thresholds = { acceptable: ["England and Wales"], fallback: ["New York", "Delaware"] };
  }
  return entry;
}

const readPlaybook = () => createFirmDocuments({ root }).readPlaybook();

describe("readPlaybook", () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "playbook-"));
    await mkdir(playbookDir(), { recursive: true });
    for (const clauseType of CLAUSE_TYPES) await writeEntry(clauseType, validEntry(clauseType));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("returns one entry per clause type, keyed by clause type", async () => {
    const playbook = await readPlaybook();

    expect(Object.keys(playbook)).toEqual([...CLAUSE_TYPES]);
    expect(playbook.exclusions).toEqual({
      standardPosition: "Standard for exclusions.",
      fallbackPosition: "Fallback for exclusions.",
      limit: "Limit for exclusions.",
      required: true,
      standardWording: ["Wording for exclusions."],
    });
    expect(playbook["term-and-survival"].thresholds).toEqual({
      minimumMonths: { acceptable: 36, fallback: 24, deviates: 12 },
    });
    expect(playbook["governing-law-and-jurisdiction"].thresholds).toEqual({
      acceptable: ["England and Wales"],
      fallback: ["New York", "Delaware"],
    });
  });

  it("names a missing entry", async () => {
    await unlink(join(playbookDir(), "remedies.json"));

    const read = readPlaybook();

    await expect(read).rejects.toThrow(MalformedPlaybookError);
    await expect(read).rejects.toMatchObject({
      name: "MalformedPlaybookError",
      clauseType: "remedies",
      message: "Playbook entry 'remedies' is invalid: file playbook/nda/remedies.json is missing.",
    });
  });

  it("passes on a read failure other than a missing file", async () => {
    await unlink(join(playbookDir(), "remedies.json"));
    await mkdir(join(playbookDir(), "remedies.json"));

    await expect(readPlaybook()).rejects.toMatchObject({ code: "EISDIR" });
  });

  it("names an entry that is not JSON", async () => {
    await writeFile(join(playbookDir(), "exclusions.json"), "{ not json");

    await expect(readPlaybook()).rejects.toThrow(
      /^Playbook entry 'exclusions' is invalid: not valid JSON \(.+\)\.$/,
    );
  });

  it("names an entry with a missing or empty field, and the field", async () => {
    const { limit: _limit, ...entry } = validEntry("no-warranty");
    await writeEntry("no-warranty", { ...entry, standardPosition: "  " });

    await expect(readPlaybook()).rejects.toThrow(
      /^Playbook entry 'no-warranty' is invalid: standardPosition: [^;]+; limit: [^;]+\.$/,
    );
  });

  it("rejects a field the playbook does not have", async () => {
    await writeEntry("remedies", { ...validEntry("remedies"), notes: "draft" });

    await expect(readPlaybook()).rejects.toThrow(/^Playbook entry 'remedies' is invalid: .*notes/);
  });

  it("requires standard wording on a required clause type", async () => {
    const { standardWording: _wording, ...entry } = validEntry("exclusions");
    await writeEntry("exclusions", entry);

    await expect(readPlaybook()).rejects.toThrow(
      "Playbook entry 'exclusions' is invalid: standardWording: a required clause type needs standard wording.",
    );
  });

  it("rejects empty standard wording", async () => {
    await writeEntry("exclusions", { ...validEntry("exclusions"), standardWording: [] });

    await expect(readPlaybook()).rejects.toThrow(
      /^Playbook entry 'exclusions' is invalid: standardWording: /,
    );
  });

  it("lets an optional clause type leave out standard wording", async () => {
    const { standardWording: _wording, ...entry } = validEntry("indemnity");
    await writeEntry("indemnity", { ...entry, required: false });

    const playbook = await readPlaybook();

    expect(playbook.indemnity.required).toBe(false);
    expect(playbook.indemnity.standardWording).toBeUndefined();
  });

  it("requires thresholds on term & survival and on governing law", async () => {
    const { thresholds: _thresholds, ...entry } = validEntry("term-and-survival");
    await writeEntry("term-and-survival", entry);

    await expect(readPlaybook()).rejects.toThrow(
      /^Playbook entry 'term-and-survival' is invalid: thresholds: /,
    );
  });

  it("rejects thresholds on any other clause type", async () => {
    await writeEntry("remedies", {
      ...validEntry("remedies"),
      thresholds: validEntry("term-and-survival").thresholds,
    });

    await expect(readPlaybook()).rejects.toThrow(
      /^Playbook entry 'remedies' is invalid: .*thresholds/,
    );
  });

  it.each([
    [24, 24, 12],
    [36, 24, 24],
    [36, 12, 24],
  ])(
    "rejects survival thresholds that are not strictly decreasing: %i, %i, %i",
    async (acceptable, fallback, deviates) => {
      await writeEntry("term-and-survival", {
        ...validEntry("term-and-survival"),
        thresholds: { minimumMonths: { acceptable, fallback, deviates } },
      });

      await expect(readPlaybook()).rejects.toThrow(
        "Playbook entry 'term-and-survival' is invalid: thresholds.minimumMonths: acceptable > fallback > deviates is required.",
      );
    },
  );

  it("rejects a governing law listed as both acceptable and fallback", async () => {
    await writeEntry("governing-law-and-jurisdiction", {
      ...validEntry("governing-law-and-jurisdiction"),
      thresholds: {
        acceptable: ["England and Wales"],
        fallback: ["New York", "England and Wales"],
      },
    });

    await expect(readPlaybook()).rejects.toThrow(
      "Playbook entry 'governing-law-and-jurisdiction' is invalid: thresholds: a governing law cannot be both acceptable and fallback.",
    );
  });

  it("rejects a governing-law threshold with no acceptable law", async () => {
    await writeEntry("governing-law-and-jurisdiction", {
      ...validEntry("governing-law-and-jurisdiction"),
      thresholds: { acceptable: [], fallback: ["New York"] },
    });

    await expect(readPlaybook()).rejects.toThrow(
      /^Playbook entry 'governing-law-and-jurisdiction' is invalid: thresholds.acceptable: /,
    );
  });
});
