import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The guard's default root is the data directory the server resolved at start-up (CODE2VERSE_DATA_DIR, made real by conf).
// Point it at a throwaway folder reached through a symlink before the workspace module, and with it conf, is loaded.
type WorkspaceModule = typeof import("../src/utils/workspace");
let workspace: WorkspaceModule;
let scratch: string;
let data: string;

beforeAll(async () => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), "c2d-studio-guard-")));
  data = join(scratch, "data");
  mkdirSync(join(data, "workspaces", "pride_web_previs_demo"), { recursive: true });
  symlinkSync(data, join(scratch, "data-link"));
  process.env.CODE2VERSE_DATA_DIR = join(scratch, "data-link");
  workspace = await import("../src/utils/workspace");
});

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe("isStudioWorkspaceDirectory", () => {
  test("Studio projects under the real data/workspaces folder are matched", () => {
    expect(workspace.isStudioWorkspaceDirectory(join(data, "workspaces"))).toBe(true);
    expect(workspace.isStudioWorkspaceDirectory(join(data, "workspaces", "pride_web_previs_demo"))).toBe(true);
    expect(workspace.isStudioWorkspaceDirectory(join(data, "workspaces", "pride_web_previs_demo", "assets", "c2d_trumanmap", "S01", "g1"))).toBe(true);
    expect(workspace.isStudioWorkspaceDirectory(`${join(data, "workspaces", "a", "..", "b")}/`)).toBe(true);
  });

  test("look-alike names and paths that normalise outside are not matched", () => {
    expect(workspace.isStudioWorkspaceDirectory(join(data, "workspaces-foo"))).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory(join(data, "workspaces2", "p"))).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory(join(data, "workspaces", "..", "settings"))).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory(data)).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory(join(data, "other", "workspaces", "u1"))).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory(scratch)).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory("/")).toBe(false);
  });

  test("an explicit data directory is used as given", () => {
    expect(workspace.isStudioWorkspaceDirectory("/srv/c2v/data/workspaces/p1", "/srv/c2v/data")).toBe(true);
    expect(workspace.isStudioWorkspaceDirectory("/srv/c2v/data/workspaces/p1", "/srv/c2v/data/")).toBe(true);
    expect(workspace.isStudioWorkspaceDirectory("/srv/c2v/database/workspaces/p1", "/srv/c2v/data")).toBe(false);
    expect(workspace.isStudioWorkspaceDirectory("/home/me/projects/film", "/srv/c2v/data")).toBe(false);
  });
});
