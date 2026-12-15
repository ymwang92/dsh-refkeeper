# dsh-refkeeper 0.2.1 Release Notes

- The standalone, host-independent MCP server provides eight tools over local stdio and Streamable HTTP, shares extraction, verification, export, audit and the `refs/` library with the DSH plugin, and supports private mode with `REFKEEPER_PRIVATE_MODE=1`.
- Registry results fill captured entries with bibliographic metadata, including the full author list, journal or publisher, volume, issue, pages and DOI.
- The panel and exports show ISBN, report number, LCCN, OCLC and Open Library ID.
- Journal-style reference lines are recognized; registry-title `<scp>` and LaTeX markup is cleaned up; duplicate registry authors are merged.
- A registry timeout no longer vetoes evidence from other sources. Truncated captures explain how much text was scanned and what remains unscanned.
- Audit the local reference library with `/refs audit` or the read-only MCP `ref_audit` tool; check numeric citations in supplied text with `ref_consistency`.
- The audit report distinguishes an empty library from a failed capture, explains whole-library coverage and scrolling, and emits indented pure JSON when requested.
- Use the new Zotero search translator to look up items by DOI or ISBN through the local Refkeeper service.
- The repository provides plugin marketplace manifests for Claude Code, Codex/ChatGPT, WorkBuddy, Cursor, GitHub Copilot and VS Code.
- Better BibTeX citekey generation is available as an optional strategy; legacy citekeys remain the default.
- Older arXiv identifiers and additional bibliographic identifiers are recognized; registry normalization and numeric citation checks are more consistent.

## Install

```bash
npm install dsh-refkeeper@0.2.1
```

See the [full changelog](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md).

# dsh-refkeeper 0.2.1 发布说明

- 独立且不依赖宿主的 MCP server 现提供八个本地 stdio 和 Streamable HTTP 工具，与 DSH 插件共用提取、核验、导出、审计逻辑及 `refs/` 文献库，并支持通过 `REFKEEPER_PRIVATE_MODE=1` 开启隐私模式。
- 注册表结果会补全捕获条目的文献信息，包括完整作者列表、期刊或出版社、卷、期、页码和 DOI。
- 面板和导出会显示 ISBN、报告号、LCCN、OCLC 与 Open Library ID。
- 可识别期刊式参考文献行；会清理注册表题名中的 `<scp>` 与 LaTeX 标记，并合并重复作者。
- 单个注册表超时不再否决其他来源的证据。捕获被截断时会说明已扫描的文本量以及未扫描的部分。
- 使用 `/refs audit` 或只读 MCP 工具 `ref_audit` 审计本地文献库；使用 `ref_consistency` 检查指定文本中的数字引用。
- 审计报告会区分空库与捕获失败，说明全库检查范围并提示滚动查看；需要 JSON 时输出带缩进的纯 JSON。
- 新增 Zotero 搜索翻译器，可通过本地 Refkeeper 服务按 DOI 或 ISBN 查找条目。
- 仓库提供 Claude Code、Codex/ChatGPT、WorkBuddy、Cursor、GitHub Copilot 和 VS Code 的插件市场清单。
- 可选使用 Better BibTeX citekey 策略；默认仍使用兼容旧行为的 `legacy`。
- 支持更多历史 arXiv 与书目标识符；注册表规范化和数字引用检查得到改进。

## 安装

```bash
npm install dsh-refkeeper@0.2.1
```

完整更新记录见[变更日志](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md)。
