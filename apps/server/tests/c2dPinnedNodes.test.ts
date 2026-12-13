import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// C2D: 白模预演 TrumanMap 是固定的 C2D 修改版，插件管理和各种安装入口都不能覆盖或卸载它，
// 但启动时把我们自己的构建复制进数据目录（initializePlugins）必须照常工作。
type InstallModule = typeof import("../src/utils/plugins/install");
type PinnedModule = typeof import("../src/utils/plugins/pinnedNodes");
let install: InstallModule;
let pinned: PinnedModule;
let initializePlugins: typeof import("../src/utils/plugins/initialize").default;
let scratch: string;
let nodes: string;

const nodeSource = (name: string, version: string, body = "") =>
  `/*! code2verseNode:${JSON.stringify({ name, version })} */\nconst host = globalThis.code2verseNodeHost;\nglobalThis.code2verseNodes = { ...globalThis.code2verseNodes };\ncode2verseNodes.${name} = { host${body ? `, ${body}` : ""} };\n`;

beforeAll(async () => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), "c2d-pinned-")));
  process.env.CODE2VERSE_DATA_DIR = join(scratch, "data");
  nodes = join(scratch, "data", "nodes");
  install = await import("../src/utils/plugins/install");
  pinned = await import("../src/utils/plugins/pinnedNodes");
  initializePlugins = (await import("../src/utils/plugins/initialize")).default;
});

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe("pinned node helper", () => {
  test("only trumanMap is pinned", () => {
    expect(pinned.isPinnedNode("trumanMap")).toBe(true);
    for (const name of ["imageNode", "trumanmap", "TrumanMap", "trumanMap.umd.js", "", undefined, null, 1]) {
      expect(pinned.isPinnedNode(name)).toBe(false);
    }
  });

  test("assertNodeNotPinned refuses trumanMap with a 409 and the Chinese message", () => {
    let caught: unknown;
    try { pinned.assertNodeNotPinned("trumanMap"); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe("场景布局板 TrumanMap 已固定为 C2D 修改版，不能通过插件管理或手动安装来更新、覆盖或卸载");
    expect((caught as { status?: number }).status).toBe(409);
    expect(() => pinned.assertNodeNotPinned("imageNode")).not.toThrow();
  });
});

describe("startup copy and install guard", () => {
  test("startup copy installs our trumanMap build, then manual or forced installs cannot overwrite it", async () => {
    const build = join(scratch, "build", "nodes");
    mkdirSync(build, { recursive: true });
    const ours = nodeSource("trumanMap", "0.16.47", "c2d: true");
    writeFileSync(join(build, "trumanMap.umd.js"), ours);
    await initializePlugins(nodes, build, /^[a-z][a-zA-Z0-9]*\.umd\.js$/, "c2d-build-1");
    expect(readFileSync(join(nodes, "trumanMap.umd.js"), "utf8")).toBe(ours);

    const upstream = nodeSource("trumanMap", "9.9.9");
    // 普通安装、开发者设置里的强制安装都走 installNode。
    await expect(install.installNode("trumanMap.umd.js", upstream)).rejects.toThrow(pinned.pinnedNodeMessage);
    await expect(install.installNode("trumanMap.umd.js", upstream, true)).rejects.toMatchObject({ status: 409 });
    expect(readFileSync(join(nodes, "trumanMap.umd.js"), "utf8")).toBe(ours);

    // 新构建（版本号变化）启动时照常用我们的新文件覆盖。
    const oursNext = nodeSource("trumanMap", "0.16.47", "c2d: 2");
    writeFileSync(join(build, "trumanMap.umd.js"), oursNext);
    await initializePlugins(nodes, build, /^[a-z][a-zA-Z0-9]*\.umd\.js$/, "c2d-build-2");
    expect(readFileSync(join(nodes, "trumanMap.umd.js"), "utf8")).toBe(oursNext);
  });

  test("other nodes still install and update as before", async () => {
    await expect(install.installNode("demoNode.umd.js", nodeSource("demoNode", "1.0.0"))).resolves.toEqual({ name: "demoNode" });
    await expect(install.installNode("demoNode.umd.js", nodeSource("demoNode", "1.0.1"))).resolves.toEqual({ name: "demoNode" });
    expect(readFileSync(join(nodes, "demoNode.umd.js"), "utf8")).toContain("\"1.0.1\"");
  });

  test("legacy scaffold plugin artifacts are rejected with a clear message", async () => {
    const legacyMessage = "这个插件是用旧版脚手架构建的，请用当前的脚手架重新构建后再安装";
    const oldHeaderPrefix = ["toon", "flow"].join("");
    await expect(install.installNode("oldFakeNode.umd.js", `/*! ${oldHeaderPrefix}Node:{"name":"oldFakeNode","version":"1.0.0"} */\nconsole.log("fake");\n`))
      .rejects.toThrow(legacyMessage);
    await expect(install.installTool("oldFakeTool.tool.js", `/*! ${oldHeaderPrefix}Tool:{"name":"oldFakeTool","displayName":"Old","version":"1.0.0","description":"d","components":[],"configRules":[]} */\nexport default {};\n`))
      .rejects.toThrow(legacyMessage);
    await expect(install.installExt("oldFake.ext.js", `/*! ${oldHeaderPrefix}Ext:{"id":"ext-oldFake","displayName":"Old","extensions":["foo"],"resourceKind":"file","version":"1.0.0"} */\nglobalThis.${oldHeaderPrefix}Exts = {};\n`))
      .rejects.toThrow(legacyMessage);
  });
});
