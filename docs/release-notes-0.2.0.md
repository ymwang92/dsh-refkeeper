# dsh-refkeeper 0.2.0 Release Notes

- A standalone, host-independent MCP server provides six tools over local stdio and Streamable HTTP, sharing extraction, verification, export and the `refs/` library with the DSH plugin.
- Registry results fill captured entries with bibliographic metadata, including the full author list, journal or publisher, volume, issue, pages and DOI.
- The panel and exports show ISBN, report number, LCCN, OCLC and Open Library ID.
- Journal-style reference lines are recognized; registry-title `<scp>` and LaTeX markup is cleaned up; duplicate registry authors are merged.
- A registry timeout no longer vetoes evidence from other sources. Truncated captures explain how much text was scanned and what remains unscanned.

## Install

```bash
npm install dsh-refkeeper@0.2.0
```

See the [full changelog](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md).

# dsh-refkeeper 0.2.0 发布说明

- 新增与宿主无关的 MCP server，提供六个工具和本地 stdio、Streamable HTTP 两种传输；它与 DSH 插件共用提取、核验、导出逻辑及 `refs/` 文献库。
- 注册表返回的信息会补全捕获条目，包括完整作者列表、期刊或出版社、卷、期、页码和 DOI。
- 面板和导出现在会显示 ISBN、报告号、LCCN、OCLC 与 Open Library ID。
- 现在可以识别期刊式参考文献行，并会清理注册表题名中的 `<scp>` 与 LaTeX 标记、合并重复作者。
- 一个注册表超时不再否决其他来源已找到的证据。捕获被截断时会说明已扫描的文本量以及未扫描的部分。

## 安装

```bash
npm install dsh-refkeeper@0.2.0
```

完整更新记录见[变更日志](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md)。
