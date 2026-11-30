import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../.github/factory/bundle.sh", import.meta.url));
const BRANCH = "agent/issue-7";

let root: string;
/** The build's checkout, on BRANCH, which starts at `base`. */
let repo: string;
/** A clone that has only the base, like the owner's after `git fetch origin`. */
let clone: string;
let out: string;
let base: string;

function git(cwd: string, ...args: string[]): string {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
  const config = [...identity, "-c", "commit.gpgsign=false"];
  return execFileSync("git", [...config, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

/** Commits a new file to the build's checkout, and returns the commit. */
function commit(file: string): string {
  writeFileSync(join(repo, file), `${file}\n`);
  git(repo, "add", file);
  git(repo, "commit", "--quiet", "-m", `Add ${file}`);
  return git(repo, "rev-parse", "HEAD");
}

/** Writes a file the run hands to the publish job. */
function writeOutput(file: string): void {
  writeFileSync(join(out, file), `${file}\n`);
}

function bundle() {
  const args = [SCRIPT, out, BRANCH, base, "pr-title.txt", "pr-body.md"];
  const { status, stdout } = spawnSync("bash", args, { cwd: repo, encoding: "utf8" });
  return { status, stdout, bundled: existsSync(join(out, "commits.bundle")) };
}

/** Fetches the bundle's branch into the clone, and returns the commit it's at. */
function fetchBundle(): string {
  const refspec = `refs/heads/${BRANCH}:refs/heads/recovered`;
  git(clone, "fetch", "--quiet", join(out, "commits.bundle"), refspec);
  return git(clone, "rev-parse", "recovered");
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "factory-bundle-"));
  repo = join(root, "repo");
  clone = join(root, "clone");
  out = join(root, "out");
  mkdirSync(repo);
  mkdirSync(out);
  git(repo, "init", "--quiet");
  base = commit("base.txt");
  git(root, "clone", "--quiet", repo, clone);
  git(repo, "switch", "--quiet", "--create", BRANCH);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("bundle.sh on a hand-back", () => {
  beforeEach(() => writeOutput("blocked.md"));

  it("bundles the commits, for a clone that has only the base", () => {
    commit("one.txt");
    const head = commit("two.txt");

    expect(bundle()).toMatchObject({ status: 0, bundled: true });
    expect(fetchBundle()).toBe(head);
    expect(git(clone, "rev-list", "--count", `${base}..recovered`)).toBe("2");
  });

  it("makes no bundle when there are no commits", () => {
    expect(bundle()).toMatchObject({ status: 0, bundled: false });
  });

  it("warns about uncommitted changes, and bundles only the commits", () => {
    const head = commit("one.txt");
    writeFileSync(join(repo, "one.txt"), "edited\n");
    writeFileSync(join(repo, "untracked.txt"), "new\n");

    const { status, stdout } = bundle();

    expect(status).toBe(0);
    expect(stdout).toContain("::warning::");
    expect(stdout).toContain("M one.txt");
    expect(stdout).toContain("?? untracked.txt");
    expect(fetchBundle()).toBe(head);
    expect(git(clone, "show", "recovered:one.txt")).toBe("one.txt");
    expect(git(clone, "ls-tree", "--name-only", "recovered")).toBe("base.txt\none.txt");
  });

  it("keeps the hand-back, without a bundle, when the branch is missing", () => {
    git(repo, "branch", "--move", "renamed");

    const result = bundle();

    expect(result).toMatchObject({ status: 0, bundled: false });
    expect(result.stdout).toContain(`::warning::There is no branch ${BRANCH}`);
  });
});

describe("bundle.sh on a normal finish", () => {
  it("bundles the commits", () => {
    writeOutput("pr-title.txt");
    writeOutput("pr-body.md");
    const head = commit("one.txt");

    expect(bundle()).toMatchObject({ status: 0, bundled: true });
    expect(fetchBundle()).toBe(head);
  });

  it("accepts a clean checkout whatever git's status settings are", () => {
    writeOutput("pr-title.txt");
    writeOutput("pr-body.md");
    commit("one.txt");
    git(repo, "config", "status.branch", "true");

    expect(bundle()).toMatchObject({ status: 0, bundled: true });
  });

  it("fails for a missing PR file", () => {
    writeOutput("pr-title.txt");
    commit("one.txt");

    const result = bundle();

    expect(result).toMatchObject({ status: 1, bundled: false });
    expect(result.stdout).toContain("::error::The run wrote neither pr-body.md nor blocked.md.");
  });

  it("fails for uncommitted changes", () => {
    writeOutput("pr-title.txt");
    writeOutput("pr-body.md");
    commit("one.txt");
    writeFileSync(join(repo, "untracked.txt"), "new\n");

    const result = bundle();

    expect(result).toMatchObject({ status: 1, bundled: false });
    expect(result.stdout).toContain("::error::The run left changes uncommitted:");
    expect(result.stdout).toContain("?? untracked.txt");
  });

  it("fails when there are no commits", () => {
    writeOutput("pr-title.txt");
    writeOutput("pr-body.md");

    const result = bundle();

    expect(result).toMatchObject({ status: 1, bundled: false });
    expect(result.stdout).toContain("::error::The run made no commits.");
  });
});
