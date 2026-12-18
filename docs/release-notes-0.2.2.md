# dsh-refkeeper 0.2.2 Release Notes

- Export reference lists in GB/T 7714, APA 7 and IEEE, and render LaTeX/Word citation macros.
- Order reference lists and citation macros by first identifier occurrence with `/refs export --cite-text=<body>` or MCP `ref_export.citationText`. Without text, the host command retains capture order and MCP retains the supplied reference order; structured exports ignore citation text.
- Normalize GB/T 7714 Western and Chinese author names, author truncation, punctuation, publisher and DOI output; APA 7 and IEEE punctuation now follows each style consistently.
- Fix citation-macro selections alongside BibTeX/RIS so each format gets its own flag, and pass citation text through the host export renderer and MCP `ref_export`.
- `--format=both` remains the BibTeX + RIS shorthand and cannot be combined with another format.

## Install

```bash
npm install dsh-refkeeper@0.2.2
```

See the [full changelog](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md).

# dsh-refkeeper 0.2.2 发布说明

- 新增 GB/T 7714、APA 7、IEEE 参考文献表，以及 LaTeX/Word 引用宏。
- 使用 `/refs export --cite-text=<正文>` 或 MCP `ref_export.citationText`，可按标识符在正文中的首次出现顺序排列参考文献表和引用宏。不提供正文时，宿主命令保留捕获顺序，MCP 保留传入文献顺序；结构化导出不受正文影响。
- 规范化 GB/T 7714 的中西文作者姓名、作者截断、标点、出版社和 DOI 输出；APA 7 与 IEEE 标点按各自格式统一。
- 修复同时选择引用宏与 BibTeX/RIS 时的格式标记冲突，并确保正文传入宿主导出渲染器和 MCP `ref_export`。
- `--format=both` 仍是 BibTeX + RIS 的简写，不能与另一种格式混用。

## 安装

```bash
npm install dsh-refkeeper@0.2.2
```

完整更新记录见[变更日志](https://github.com/ymwang92/dsh-refkeeper/blob/main/CHANGELOG.md)。
