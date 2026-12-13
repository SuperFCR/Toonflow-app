# Code2Verse Studio

Code2Verse Studio 是多镜头短片创作与全自动流水线工作台：左栏浏览项目与停因，中栏发起全自动运行、查看分步记录与对话协作，右栏在无限画布、成片预览与未完成清单之间切换。它配合 Code2Verse 流水线使用，通过本机 Code2Verse Sidecar（默认 `http://127.0.0.1:8795`，可用 `C2D_SIDECAR_ORIGIN` 指定）读写流水线各阶段产物并发起运行。

文档入口见 [docs/readme.md](./docs/readme.md)，代码约定见 [AGENTS.md](./AGENTS.md)。

## 安装依赖与构建

需要 Git 和 `package.json` 中指定的 [Bun 1.4.5](https://bun.sh/)；处理音视频需要系统安装 FFmpeg。在仓库根目录执行：

```sh
bun install --frozen-lockfile

# 构建内置节点、工具、文件扩展、Web 与 Server，产物在 build/
bun run build:server

# 运行构建好的服务，默认 http://127.0.0.1:3000
bun run start:server
```

服务默认把设置、插件和工作区放在仓库根目录的 `data/`（已被 Git 忽略）。端口、监听地址和数据目录可以分别用 `CODE2VERSE_SERVER_PORT`、`CODE2VERSE_SERVER_HOST`、`CODE2VERSE_DATA_DIR` 指定。服务没有独立的登录鉴权，不要把端口直接开放到公网。

类型检查和构建按工作区分别执行，例如 `bun run --cwd apps/web typecheck`、`bun run --cwd apps/server build`。

## 目录说明

```text
apps/
  web/                 Vue 页面：三栏外壳、中栏运行与助手、右栏画布/成片/清单与设置
  server/              业务接口与 Agent 运行时
packages/
  assets/              共享图片与图标
  i18n/                多语言字典、运行时与文案抽取
  nodes/               内置画布节点（含 c2d 开头的 Code2Verse 节点和白模预演）
  nodeScaffold/        节点开发脚手架与运行时
  nodeShared/          节点之间共享的组件与业务逻辑
  tools/               Agent 工具插件（含 c2dOperator）
  toolScaffold/        工具开发脚手架与运行时
  ext/                 文件扩展（图片、媒体、Markdown、文本、画布节点）
  extScaffold/         文件扩展脚手架
  providers/           文本与媒体模型提供方的类型契约
  skills/              Markdown 技能及附属资料
  mcp/                 MCP 服务与协议适配
  ffmpeg/              FFmpeg 能力
docs/                  文档入口
build/                 构建产物，不提交
data/                  本机运行数据，不提交
```

## 来源说明

本项目基于开源项目 Toonflow（MIT 许可，版权 HBAI-Ltd），许可声明见 [LICENSE](./LICENSE)。
