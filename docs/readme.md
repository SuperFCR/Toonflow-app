# Code2Verse Studio 文档目录

[返回项目首页](../README.md)

## 使用与开发

- [项目首页](../README.md)：产品介绍、安装依赖与构建、目录说明。
- [开发与扩展指南](./development.md)：源码运行、插件扩展、桌面打包和本机发布。
- [贡献指南](../CONTRIBUTING.md)与[开发规范](../AGENTS.md)：参与项目的约定。
- [多语言维护说明](../packages/i18n/readme.md)：字典抽取、动态文案、前后端接入和语言回退。
- [多语言回归记录](../packages/i18n/regression.md)：已完成的检查与已知范围。
- [MCP 接入说明](../packages/mcp/README.md)：外部客户端连接与工具能力。

## 目录约定

```text
docs/
  readme.md          文档入口
  development.md     开发与扩展指南
  images/            文档图片
    screenshots/     产品截图
```

各子包的实现与维护说明保留在对应 `packages/` 目录。图片统一复用 `images/`，移动文件时同时更新 Markdown 和 HTML 中的相对链接。
