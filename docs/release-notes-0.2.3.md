# dsh-refkeeper 0.2.3 Release Notes

- Order reference lists and citation macros by first appearance of identifiers, LaTeX citekeys, and author-year citations in manuscript text.
- Match citekeys case-sensitively across the legacy, Better BibTeX, and Unicode key strategies; skip ambiguous keys and ambiguous author-year matches.
- Add parenthetical and narrative author-year matching, Unicode defaults for citation macros, and a restored manuscript-text field in the capture panel.
- Cache successful registry responses per workspace for 10 minutes (up to 512 entries), coalesce identical in-flight lookups, and limit capture lookup concurrency to three workers.
- Add bilingual manuscript examples and a reproducible stdio MCP demo. Structured exports remain byte-identical when citation text is supplied.

## Install

```bash
npm install dsh-refkeeper@0.2.3
```

See the [full changelog](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md).

# dsh-refkeeper 0.2.3 发布说明

- 参考文献表与引用宏可按正文中标识符、LaTeX citekey 和作者-年份引用的首次出现顺序排列。
- citekey 区分大小写，并匹配 legacy、Better BibTeX、Unicode 三种策略生成的 key；歧义 key 和歧义作者-年份匹配会跳过。
- 增加括号式与叙述式作者-年份匹配、引用宏的 Unicode 默认值，并恢复捕获面板的书稿正文输入框。
- 成功的注册表响应按工作区缓存 10 分钟（最多 512 条）；相同进行中查询会合并，捕获查询最多使用三个并发工作线程。
- 增加中英双语书稿示例和可复现的 stdio MCP 演示。提供引用正文时，结构化导出仍逐字节保持不变。

## 安装

```bash
npm install dsh-refkeeper@0.2.3
```

完整更新记录见[变更日志](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md)。
