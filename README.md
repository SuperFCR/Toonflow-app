# Code2Verse Studio

Code2Verse Studio 是多镜头短片创作的画布：在无限画布上整理剧本、分镜、角色与场景素材，用 3D 白模预演搭景排机位，再按镜头生成视频。它配合 Code2Verse 流水线使用，画布上的 c2d 节点和工具通过本机的 Code2Verse Sidecar（默认 `http://127.0.0.1:8795`，可用 `C2D_SIDECAR_ORIGIN` 指定）读写流水线各阶段的产物。

文档入口见 [docs/readme.md](./docs/readme.md)，开发说明见 [开发与扩展指南](./docs/development.md)，代码约定见 [AGENTS.md](./AGENTS.md)。

## 安装依赖与构建

需要 Git 和 `package.json` 中指定的 [Bun 1.4.5](https://bun.sh/)；生成和处理音视频需要系统里有 FFmpeg。在仓库根目录执行：

```sh
bun install --frozen-lockfile

# 构建内置节点、工具、文件扩展、Web 与 Server，产物在 build/
bun run build:server

# 运行构建好的服务，默认 http://127.0.0.1:3000
bun run start:server
```

服务默认把设置、插件和工作区放在仓库根目录的 `data/`（已被 Git 忽略）。端口、监听地址和数据目录可以分别用 `TOONFLOW_SERVER_PORT`、`TOONFLOW_SERVER_HOST`、`TOONFLOW_DATA_DIR` 指定，这些变量名暂时沿用原名。服务没有独立的登录鉴权，不要把端口直接开放到公网。

开发时可以分开启动：

```sh
bun run dev:plugins   # 构建节点、工具和文件扩展并同步到 data/，首次开发或改了插件后执行
bun run dev           # 同时启动 Web（http://localhost:5173）与业务 Server
```

类型检查和构建按工作区分别执行，例如 `bun run --cwd apps/web typecheck`、`bun run --cwd apps/server build`。完整的命令表、桌面端构建和多语言维护见 [开发与扩展指南](./docs/development.md)。

## 目录说明

```text
apps/
  web/                 Vue 页面：首页、设置、工作区、画布与文档
  server/              业务接口与 Agent 运行时，桌面端复用同一服务
  desktop/             Electrobun 桌面壳、构建脚本与安装器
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
  startup/             桌面原生启动窗口与动画
docs/                  开发文档与图片
build/                 构建产物，不提交
data/                  本机运行数据，不提交
```

## 来源说明

本项目基于开源项目 Toonflow（MIT 许可，版权 HBAI-Ltd），许可声明见 [LICENSE](./LICENSE)。
