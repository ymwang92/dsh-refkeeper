# dsh-refkeeper 0.3.0

Release date: 2026-12-31

## Highlights

- **Citation-text ordering:** Finished reference lists and citation macros can follow identifiers, LaTeX citekeys, and parenthetical or narrative author-year citations in supplied text. Citekeys use the exporter's generated key spellings across legacy, Better BibTeX, and Unicode strategies. Existing output bytes remain unchanged when citation text is not supplied; structured exports continue to ignore it.
- **Offline tagged-text parsing:** Added EndNote, RefWorks, CNKI, and Wanfang formats, including GB/T 7714 `[D]`, `[D/OL]`, `[C]//`, `[M]`, and `[J/OL]`. Parsing includes author-list cleanup and extraction of `[J/OL]` URLs.
- **Explicit multilingual aliases:** A local v1 `refs/aliases.json` can define bidirectional title, author, and container spellings. Alternate title and author metadata are retained. MCP rereads the file on every `ref_verify` and on `ref_library_save` requests with `verifyFirst=true`; no server restart is required.
- **Offline Chinese example:** `docs/examples/zh-import/` demonstrates the real parser, alias loader, and judge against a clearly labeled synthetic local fixture. It makes no registry requests.

This is an additive release with no breaking changes. It does not add automatic translation or live CNKI/Wanfang lookup. The example's `verified/3` result is local fixture output, not live registry verification.

## Install

```sh
npm install dsh-refkeeper@0.3.0
```

See the [changelog](../CHANGELOG.md) for the complete release history.

## 中文

### 更新内容

- **按正文引用排序：** 参考文献表和引用宏可按正文中标识符、LaTeX citekey、括号式或叙述式作者-年份引用的首次出现顺序排序。citekey 使用导出器生成的真实键名，并兼容 legacy、Better BibTeX 与 Unicode 策略。未传正文引用时既有输出字节保持不变；结构化导出继续忽略正文引用。
- **带标签文本离线解析：** 新增 EndNote、RefWorks、知网和万方格式，包括 GB/T 7714 `[D]`、`[D/OL]`、`[C]//`、`[M]`、`[J/OL]`；包含作者列表清理和 `[J/OL]` URL 提取。
- **显式多语言别名：** 本地 v1 `refs/aliases.json` 可配置双向标题、作者和刊名写法；替代标题与作者元数据会被保留。MCP 会在每次 `ref_verify`，以及 `verifyFirst=true` 的 `ref_library_save` 请求中重新读取别名，无需重启服务器。
- **中文离线示例：** `docs/examples/zh-import/` 使用真实解析器、别名加载器和判定器，对明确标注的合成本地记录演示流程；不会请求注册表。

这是一个不含破坏性变更的增量版本；不会自动翻译，也不会在线查询知网或万方。示例中的 `verified/3` 是本地夹具结果，不代表真实注册表核验。

## 安装

```sh
npm install dsh-refkeeper@0.3.0
```

完整历史请参阅[变更日志](../CHANGELOG.md)。
