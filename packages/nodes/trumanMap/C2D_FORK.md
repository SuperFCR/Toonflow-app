# 白模预演 TrumanMap：C2D 固定修改版说明

## 版本固定

- 本目录固定在 `@toonflow/node-truman-map` **0.16.47**：上游 Toonflow 提交 `702186d`（2026-11-27，作者 ACT丶流星雨）。
- 从这个版本起，C2D（Code2Verse）**直接修改本目录里的这份代码**，不再跟随上游 TrumanMap 的改动。
- 合并 Toonflow 上游时，`packages/nodes/trumanMap/**` 一律保留我们的版本（冲突时取 ours），**不把上游 TrumanMap 的改动合进本目录**。确实需要上游的某个修复时，人工挑出那一处改动移植过来，并记到下面的改动清单里。
- 含「固定机位」（pinned shots，关键点同时固定相机位置和看向点）的白模预演画板，只能用本修改版打开；没有 C2D 改动的 TrumanMap 打不开或读错这类画板。

## 运行时不会被插件市场覆盖

- 服务端把 `trumanMap` 节点列为「固定节点」，判断集中在 `apps/server/src/utils/plugins/pinnedNodes.ts`（`isPinnedNode` / `assertNodeNotPinned`）。
- 插件市场的「更新/安装」、本地文件安装、远程地址安装、开发者设置里的强制安装都经过 `installNode`，遇到 `trumanMap.umd.js` 一律拒绝（409）；卸载接口同样拒绝。提示文字：「白模预演 TrumanMap 已固定为 C2D 修改版，不能通过插件市场或手动安装来更新、覆盖或卸载」。
- 节点列表接口给它带上 `pinned: true`；插件市场卡片对它不再显示「更新」按钮，改为显示「已固定为 C2D 修改版」，已安装列表里也没有卸载按钮。
- 我们自己的构建照常生效：应用启动时 `initializePlugins` 把 `build/nodes/trumanMap.umd.js` 复制进数据目录，`scripts/c2d_studio_ctl.sh` 也是直接复制构建产物，这两条路都不经过安装接口，不受上述限制。
- 测试：`apps/server/tests/c2dPinnedNodes.test.ts`（`bun test`）。

## C2D 改动清单

（每次修改本目录或与之相关的宿主代码时，在下面追加一行：日期、改了什么、涉及文件。）

- 2026-12-08：新增本说明文件，固定版本。
- 2026-12-08：插件市场和安装入口不能更新、覆盖或卸载 TrumanMap。新增 `apps/server/src/utils/plugins/pinnedNodes.ts`；`apps/server/src/utils/plugins/install.ts`（`installNode` 开头拒绝）、`apps/server/src/routes/nodes/uninstall.ts`（拒绝卸载）、`apps/server/src/routes/nodes/get.ts`（返回 `pinned`）；`apps/web/src/components/settings/panels/pluginMarket/{index.vue,types.ts}`（不显示更新/卸载）；`packages/i18n/src/locales/*.json` 与 `messageSources.json` 补两条文案的全部 22 种语言；测试 `apps/server/tests/c2dPinnedNodes.test.ts`。
