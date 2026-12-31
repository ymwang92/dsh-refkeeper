# Changelog

## 0.3.0 — 2026-12-31

### Added

- Added offline parsing for EndNote, RefWorks, CNKI, and Wanfang tagged text, including GB/T 7714 `[D]`, `[D/OL]`, `[C]//`, `[M]`, and `[J/OL]` forms.
- Added explicit v1 title, author, and container aliases for multilingual verification; alternate title/author metadata is retained, and MCP reloads alias files on every `ref_verify` and on `ref_library_save` requests with `verifyFirst=true`. This does not add automatic translation or live CNKI/Wanfang lookup.
- Added a deterministic offline Chinese import example that uses the real parser, alias loader, and judge with a clearly labeled local fixture.

### Tests

- `npx vitest run --maxWorkers=1`: 60 files / 782 tests passed.

### 中文

#### 新增

- 增加 EndNote、RefWorks、知网和万方带标签文本的离线解析支持，覆盖 GB/T 7714 `[D]`、`[D/OL]`、`[C]//`、`[M]` 与 `[J/OL]` 类型。
- 增加 v1 标题、作者和刊名显式别名，用于多语言核验；保留替代标题/作者元数据，MCP 在每次 `ref_verify`，以及 `verifyFirst=true` 的 `ref_library_save` 请求中重新读取别名文件。本次不增加自动翻译或知网/万方在线检索。
- 增加确定性的中文离线导入示例，使用真实解析器、别名加载器和本地判定器，并明确标注合成记录。

#### 测试

- `npx vitest run --maxWorkers=1`：60 个文件 / 782 项测试通过。

## 0.2.3 — 2026-12-23

### Added

- Added citation-text ordering for reference lists and citation macros from identifiers, LaTeX citekeys, and author-year citations; all three sources are merged by first appearance.
- Citekeys match case-sensitively against the union of legacy, Better BibTeX, and Unicode-generated keys regardless of the output strategy. Collision suffixes follow export generation order, and ambiguous keys are skipped.
- Added parenthetical and narrative author-year matching, including semicolon-separated citations; ambiguous same-first-author/year references are skipped rather than guessed.
- Added Unicode format defaults for `citation-macro` and `citation-macro-word`; `zotero-csl` already had a Unicode format default and is unchanged. Strategy priority is explicit option > saved/configured setting > format default.
- Restored the capture-panel manuscript-text field; non-empty text is passed to `--cite-text` on export. Updated the bilingual hint to list identifier, LaTeX citekey, and author-year matching, and clarify that bare markers such as `[1]` are not recognized and structured exports ignore the text.
- Updated the English and Chinese README citation-order documentation.
- Localized the capture-scope label in the panel without changing the stored scope or host protocol.
- Added a dependency-free generator and bilingual outputs for the five manuscript formats plus Zotero CSL; the generator asserts structural export bytes are unchanged when `citationText` is supplied.
- Added a reproducible live stdio MCP demo, bilingual issue templates, and a public roadmap; linked the examples, demo, and roadmap from both READMEs and updated the registry entry description.
- Added a workspace-isolated persistent cache for successful registry responses (10-minute TTL, 512-entry cap), bounded capture lookups to three workers, and coalesced identical in-flight registry URLs.
- Added a GitHub issue-template configuration and bilingual BibTeX/RIS examples; generated structured outputs are checked byte-for-byte with and without citation text.
- Refreshed the English and Chinese panel, panel-detail, and composer screenshots to reflect the citation-order manuscript field, localized scope labels, and current editing fields.

### Tests

- `npx vitest run --maxWorkers=1`: 58 files / 735 tests passed.

## 未发布

### 新增

- 正文引用排序支持标识符、LaTeX citekey 和作者-年份引用，并按三类引用首次出现顺序统一排列参考文献表与引用宏。
- citekey 区分大小写，按 legacy、Better BibTeX、Unicode 三种策略生成的 key 并集匹配，不受导出策略影响；冲突后缀遵循导出生成顺序，歧义 key 会跳过。
- 增加括号式与叙述式作者-年份匹配，并支持同一括号内以分号分隔的多条引用；同一首作者/年份对应多篇文献时跳过、不猜。
- 为 `citation-macro` 和 `citation-macro-word` 新增 Unicode 格式默认值；`zotero-csl` 的 Unicode 格式默认值此前已存在，本次未改动。策略优先级为：显式选项 > 已保存/配置设置 > 格式默认值。
- 恢复捕获面板的书稿正文输入框；导出时会将非空正文传给 `--cite-text`。中英文提示列出标识符、LaTeX citekey 和作者-年份匹配，并说明裸编号如 `[1]` 不支持、结构化导出会忽略正文。
- 更新中英文 README 的正文引用排序说明。
- 在面板中本地化捕获范围标签，不改变已保存的范围值或宿主协议。
- 增加无依赖生成器和中英双语示例，覆盖五种书稿格式与 Zotero CSL；生成器断言提供 `citationText` 时结构化导出字节不变。
- 增加真实 stdio MCP 演示、中英双语 issue 模板与公开路线图；在双语 README 中加入示例、演示和路线图链接，并更新注册表条目说明。
- 增加 GitHub issue 模板配置与中英双语 BibTeX/RIS 示例；生成器会逐字节校验提供或不提供引用正文时结构化导出保持一致。
- 刷新中英文 panel、panel-detail 和 composer 截图，以反映引用排序正文框、scope 标签本地化与当前编辑字段。
- 为成功的注册表响应增加按工作区隔离的持久缓存（10 分钟有效期、最多 512 条）；捕获查询限制为三个并发工作线程，并合并相同 URL 的进行中请求。

### 测试

- `npx vitest run --maxWorkers=1`：58 个文件 / 735 项测试通过。

## 0.2.2 — 2026-12-18

### Added

- Reference-list exports in GB/T 7714, APA 7 and IEEE, plus LaTeX/Word citation macros. `/refs export --cite-text=<body>` and MCP `ref_export.citationText` order lists and macros by the first occurrence of identifiers in supplied manuscript text. Without text, `/refs export` retains capture order and MCP retains the supplied reference order. Structured exports ignore citation text; `--format=both` remains BibTeX + RIS.

### Changed

- GB/T 7714 author names and punctuation are normalized: Western surnames and initials use the form `MCGLYNN B L`, Chinese names stay joined, and long author lists use the first three authors plus `et al`, or `等` for Chinese works. Journal/preprint labels and duplicate publisher/place values are omitted; DOI labels use `DOI:` without a space, and URLs have no trailing period.
- APA 7 and IEEE punctuation is normalized to each style's reference-list conventions.

### Fixed

- Selecting a citation-macro format alongside BibTeX or RIS now emits separate format flags instead of combining `--format=both` with another format.
- Citation text now reaches the host export renderer and MCP `ref_export`, so citation-order rendering works through both public integrations.

Tests: 56 files / 700 tests.

### 中文

### 新增

- 新增 GB/T 7714、APA 7、IEEE 参考文献表，以及 LaTeX/Word 引用宏。`/refs export --cite-text=<正文>` 和 MCP `ref_export.citationText` 可按书稿正文中标识符首次出现的顺序排列列表和引用宏；不提供正文时，`/refs export` 保留捕获顺序，MCP 保留传入文献的顺序。结构化导出不受正文影响；`--format=both` 仍表示 BibTeX + RIS。

### 变更

- 规范化 GB/T 7714 作者格式与标点：西文姓氏和首字母采用 `MCGLYNN B L` 形式，中文姓名不额外拆开，长作者列表保留前三位，西文加 `et al`、中文加「等」。省略期刊/预印本标记及重复的出版者/出版地；DOI 标签写作无空格的 `DOI:`，URL 末尾不加句点。
- 按各自参考文献格式规范统一 APA 7 与 IEEE 标点。

### 修复

- 同时选择引用宏与 BibTeX 或 RIS 时，改为分别输出格式标记，不再把 `--format=both` 与另一种格式混用。
- 正文现在会传入宿主导出渲染器和 MCP `ref_export`，两种公开接口都能正确按引文顺序生成结果。

测试：56 个文件 / 700 项。

---

## 0.2.1 — 2026-12-16

### Added

- A host-independent MCP server with eight tools and stdio/Streamable HTTP transports, sharing extraction, verification, export and audit logic with the DSH plugin. The new `ref_audit` and `ref_consistency` tools are read-only.
- A shared reference library: entries read or written by MCP and DSH live in the same `refs/` directory.
- The panel and exports now display ISBN, report number, LCCN, OCLC and Open Library ID.
- A read-only `/refs audit` command and panel report for library status summaries and numeric citation consistency checks.
- A Zotero search translator at `zotero/Refkeeper.js` for DOI and ISBN lookups through the local Refkeeper HTTP service.
- An optional Better BibTeX citekey strategy, plus MCP private mode via `REFKEEPER_PRIVATE_MODE=1`.
- Repository marketplace manifests for Claude Code, Codex/ChatGPT, WorkBuddy, Cursor, GitHub Copilot and VS Code.

### Changed

- Audit reports explain that they cover the whole library, distinguish an empty library from a failed capture, and provide scroll guidance. JSON output is indented while remaining pure JSON; text output remains plain text.
- Citation numbering is explicitly main library first, then quarantine. Numeric markers and ranges are checked without treating ordinary parenthetical prose or years as citations.
- Zotero search results use library-compatible title and author normalization and omit duplicate container/publisher values.

### Fixed

- Parenthetical years and prose no longer produce false missing-citation findings; malformed bracket markers remain reported.
- Journal-style reference lines (`Author. “Title.” Journal Volume (Year): Pages.`) are now recognized.
- Small-caps `<scp>` tags and LaTeX escapes in registry titles are cleaned up.
- Duplicate authors returned by registries are merged.
- A timeout from one registry no longer vetoes evidence found by other sources.
- Truncated captures now report how much text was scanned and what was not scanned.

Tests: 46 files / 623 tests.

### 中文

### 新增

- 新增与宿主无关的 MCP server，提供八个工具和 stdio、Streamable HTTP 两种传输，并与 DSH 插件共用提取、核验、导出和审计逻辑。新增的 `ref_audit` 与 `ref_consistency` 均为只读工具。
- 新增共享文献库：MCP 与 DSH 插件读写的条目都存放在同一 `refs/` 目录中。
- 面板和导出现在会显示 ISBN、报告号、LCCN、OCLC 与 Open Library ID。
- 新增只读 `/refs audit` 命令和面板报告，用于汇总文献库状态并检查数字引用的一致性。
- 新增 `zotero/Refkeeper.js` 搜索翻译器，可通过本地 Refkeeper HTTP 服务按 DOI 或 ISBN 查找。
- 新增可选的 Better BibTeX citekey 策略，以及通过 `REFKEEPER_PRIVATE_MODE=1` 开启的 MCP 隐私模式。
- 仓库提供 Claude Code、Codex/ChatGPT、WorkBuddy、Cursor、GitHub Copilot 和 VS Code 的插件市场清单。

### 变更

- 审计报告会说明检查范围为整个文献库、区分空库与捕获失败，并提示滚动查看。JSON 输出增加缩进但仍为纯 JSON；文本输出保持纯文本。
- 引用编号顺序明确为主库在前、隔离区在后。数字标记和范围会参与检查，普通括号中的文字或年份不会被当作引用。
- Zotero 搜索结果采用与文献库一致的题名和作者规范化，并省略重复的容器/出版社信息。

### 修复

- 普通括号中的年份和文字不再产生错误的缺失引用报告；格式错误的方括号标记仍会报告。
- 现在可以识别期刊式参考文献行（作者. “题名.” 期刊 卷 (年份): 页码）。
- 清理注册表题名中的 small-caps `<scp>` 标签和 LaTeX 转义。
- 合并注册表返回的重复作者。
- 一个注册表超时不再否决其他来源已经找到的证据。
- 对话捕获被截断时，现在会说明已扫描的文本量以及未扫描的部分。

测试：46 个文件 / 623 项。

---

## 0.1.8 — 2026-11-26

### Added

- CSL-JSON exports preserve the original title in the Unicode-friendly `id` field; BibTeX citation keys remain ASCII-friendly, for example `anon2024`.
- Registry base URLs for Crossref, DataCite, OpenAlex, arXiv, PubMed and Open Library can be configured independently.
- An optional `mailto` contact address can be sent with registry requests.

### Changed

- Capture results report whether the scan budget truncated the conversation and how many characters were retained.

### Fixed

- Opt-in private mode sends no registry requests during capture, verification, re-verification or promotion; captures are saved as manual and marked not verified.

### 中文

### 新增

- CSL-JSON 导出会在支持 Unicode 的 `id` 字段中保留原始标题；BibTeX 引用键仍保持 ASCII 兼容，例如 `anon2024`。
- 可分别配置 Crossref、DataCite、OpenAlex、arXiv、PubMed 和 Open Library 的注册表基础 URL。
- 可选的 `mailto` 联系地址可随注册表请求发送。

### 变更

- 捕获结果会说明扫描预算是否截断了对话，以及保留了多少字符。

### 修复

- 主动开启隐私模式后，捕获、核验、重新核验和提升均不会发出注册表请求；捕获条目会作为手动记录保存并标记为未经核验。

Tests: 33 files / 544 tests.
测试：33 个文件 / 544 项。

---

## 0.1.7 — 2026-11-25

### Added

- The panel now shows ISBN, report number, LCCN, OCLC and Open Library ID in its identifier group and lets users edit those values back into the reference record.

### Changed

- Re-verification now queries every available ISBN, report number, PMID and PMCID, refreshes status and reasons after a failed check, and shows the latest verification reason in quarantine.
- A registry that times out or errors no longer vetoes evidence returned by another source; verdicts follow the sources that actually returned records.
- A near-identical title without a year is no longer sent straight to quarantine.

### Fixed

- Reference writes try temp-file-plus-rename first and use immutable snapshots with a validation journal only if atomic writing fails.
- BibTeX and RIS exports now note when a registry did not respond during verification.

### 中文

### 新增

- 面板的标识符组现在显示 ISBN、报告号、LCCN、OCLC 与 Open Library ID，并可编辑后写回文献记录。

### 变更

- 重新核验会查询可用的 ISBN、报告号、PMID 与 PMCID；即使核验未通过，也会刷新状态和原因，隔离区会显示最近一次核验原因。
- 判定依据改为实际响应并返回记录的来源；另一个注册表超时或报错，不会推翻已获得的证据。
- 年份缺失但标题几乎一致的匹配结果，不再直接被送入隔离区。

### 修复

- 文献写入会先尝试临时文件加重命名的原子写入；只有原子写入失败时，才退回不可变快照和校验日志。
- 核验期间若有注册表未能响应，BibTeX 与 RIS 导出会注明这一情况。

Tests: 33 files / 533 tests.
测试：33 个文件 / 533 项。

---

## 0.1.6 — 2026-11-18

### Added

- Read the arXiv id out of a BibTeX `eprint` field, so a pasted `@article{…}`
  that carries an eprint is looked up on arXiv instead of being searched by
  title across three registries at once.
- Route PMID and PMCID lookups through PubMed and PMC search/crosswalk respectively.
- The capture result now reports whether the conversation was cut short by the length budget.
- Recognize LCCN, OCLC and Open Library identifiers from book links; retain them in saved references and exports without treating them as verification evidence.
- Search DataCite by technical report number and Open Library by ISBN to find candidate records; a lookup hit is not verification and the existing title, year and first-author checks remain decisive.
- Provide a host-independent `dsh-refkeeper/core` entry point for pure citation helpers such as `extractIdentifiers`.

### Changed

- Treat standard numbers such as ISO 9001, GB/T 12345 and RFC 1918 as ordinary text rather than citation numbers.
- Normalize report numbers so `NTRS 123456`, `NTRS123456` and `Ntrs123456` represent the same record.
- Clarify tool descriptions that ISBNs, report numbers and URLs alone are not verification evidence; an ISBN without a title remains quarantined.
- Add an npm `prepack` hook that runs `npm run build` before packing or publishing, refreshing the generated `lib/` output.

### Fixed

- Stop classifying common protocol identifiers such as RFC 1918, RFC 2616 and RFC 5322 as report numbers; these occur too often in ordinary technical writing.
- Prevent standard identifiers such as ISO 9001, GB/T 12345 and RFC 1918 from masquerading as reference candidates.

### 中文

### 新增

- 从 BibTeX 的 `eprint` 字段读出 arXiv 编号 —— 粘进来的 `@article{…}` 带 eprint 时
  会直接查 arXiv，而不再按标题同时查三个注册表。
- PMID 与 PMCID 分别路由至 PubMed 和 PMC 搜索/交叉解析。
- 捕获结果现在会报告会话内容是否因长度预算被截断。
- 从图书链接识别 LCCN、OCLC 和 Open Library 标识符，并写入文献记录及导出；这些标识符不会作为核验依据。
- 可通过 DataCite 按报告号搜索、通过 Open Library 按 ISBN 查找候选记录；查询命中不等于核验，仍须通过既有的标题、年份和第一作者核验。
- 提供不依赖宿主的 `dsh-refkeeper/core` 入口，可导入 `extractIdentifiers` 等纯引用处理逻辑。

### 变更

- 将 ISO 9001、GB/T 12345、RFC 1918 等标准号视为普通文本，而不是文献编号。
- 归一报告号格式，使 `NTRS 123456`、`NTRS123456` 和 `Ntrs123456` 指向同一条记录。
- 更新工具描述，说明 ISBN、报告号和 URL 单独都不能作为核验依据；只有 ISBN 而没有标题的条目仍会进入隔离区。
- 新增 npm `prepack` 钩子，在打包或发布前运行 `npm run build`，刷新生成的 `lib/` 产物。

### 修复

- 不再把 RFC 1918、RFC 2616、RFC 5322 等常见协议编号识别为报告号，因为它们经常出现在普通技术写作中。
- 防止 ISO 9001、GB/T 12345、RFC 1918 等标准号冒充文献条目。

Tests: 32 files / 518 tests.
测试：32 个文件 / 518 项。

---

## 0.1.5 — 2026-11-14

A link that carries an identifier now yields a reference, a pasted BibTeX
entry is read as a reference, and the report numbers that technical
documents use are recognised — while the standard numbers that technical
documents also use are not.

### Added

- **Identifiers inside links.** `arxiv.org/abs/…`, `arxiv.org/pdf/…`,
  `arxiv.org/format/…`, `doi.org/…`, `dx.doi.org/…`, bioRxiv and medRxiv
  links already resolved; a link whose identifier was recognised now also
  produces a candidate that the registries can be asked about, so pasting a
  bare arXiv link captures the paper instead of nothing.
- **BibTeX entries.** A pasted `@article{…}` block is read as a reference:
  the `@type` maps to the entry type, `title`, `author`, `year`, `journal` or
  `booktitle`, `volume`, `number`, `pages` and `doi` are taken, `@string`
  macros are expanded, nested braces are balanced, and both `Last, First` and
  `First Last` authors become the same shape. Several blocks in one message
  are read as several references. An entry without a title is skipped rather
  than stored empty.
- **Vancouver reference lines.** The numbered style used in medicine —
  `1. Smith J, Doe A. Title. Journal. 2020;12(3):45-67.` — is parsed, with
  the surname-plus-initials author form turned into the same `Last, Initials`
  shape the other styles produce, and electronic pagination (`e12345`,
  `e1-e12`) kept.
- **More report numbers.** RFC, DOE, NASA, NTRS, NACA, DoD `AD-A` and EPA
  numbers are recognised alongside the existing PB, NUREG, WHO, GB/T and ISO
  forms.

### Changed

- **A standard number is no longer a reference.** `ISO 9001`, `GB/T 12345`
  and `RFC-1918` are read as text but never become entries. They were
  recognised before and then filtered nowhere: the confidence they carried
  was recorded and never looked at, so a research conversation mentioning
  the ISO standard produced a phantom entry every time. Report numbers now
  carry two confidences — a real report number is high, a standard number is
  low — and the candidate layer drops the low ones.
- **Report numbers are normalised.** `NTRS 123456`, `NTRS123456` and
  `Ntrs123456` were three different keys and could be stored as three
  records of one document; they are now one.

### Fixed

- **`RFC` followed by a number is no longer a report.** `RFC 1918`, `RFC
  2616`, `RFC 5322` and `RFC 2119` are protocol numbers that appear in
  ordinary technical writing, and each of them became a citation. The
  hyphenated form is recognised; the space-separated one is not.

Tests: 30 files / 455 tests.

### 中文

一个带标识符的链接现在能产生一条文献，一个粘进来的 BibTeX 条目能读成一条文献，
技术文档里用的报告号也能认出来 —— 而技术文档里同样在用的标准号不会。

### 新增

- **链接里的标识符。** `arxiv.org/abs/…`、`arxiv.org/pdf/…`、
  `arxiv.org/format/…`、`doi.org/…`、`dx.doi.org/…`、bioRxiv 与 medRxiv
  的链接本来就能解析；现在这样得到的链接还会产生一个可以拿去查注册表的候选，
  所以贴一条光秃秃的 arXiv 链接能捕获到那篇论文，而不是什么都没有。
- **BibTeX 条目。** 粘进来的 `@article{…}` 块会被读成一条引用：`@type`
  映射成条目类型，取 `title`、`author`、`year`、`journal` 或 `booktitle`、
  `volume`、`number`、`pages` 与 `doi`，`@string` 宏会被展开，花括号会配对，
  `Last, First` 与 `First Last` 两种作者写法会归一成同一种形状。一段消息里
  贴几个块就读成几条引用。没有题名的条目会被跳过，不会存成空条目。
- **Vancouver 参考文献行。** 医学常用的编号格式
  `1. Smith J, Doe A. Title. Journal. 2020;12(3):45-67.` 能解析，
  「姓 + 缩写」的作者写法会转成与其他格式一样的「姓, 缩写」形状，
  电子页码（`e12345`、`e1-e12`）也会保留。
- **更多报告号。** 除了原有的 PB、NUREG、WHO、GB/T、ISO，还认 RFC、DOE、
  NASA、NTRS、NACA、DoD 的 `AD-A` 与 EPA 编号。

### 变更

- **标准号不再算文献。** `ISO 9001`、`GB/T 12345`、`RFC-1918` 只被当成文本，
  不会成为条目。以前它们是能识别的，而那个置信度只是记下来、从没被看过，
  于是研究对话里提一次 ISO 标准就会凭空多出一条条目。现在报告号有两档置信度 ——
  真报告号高、标准号低 —— 候选层会把低的那一档丢掉。
- **报告号会归一。** `NTRS 123456`、`NTRS123456` 与 `Ntrs123456` 以前是三个
  不同的键，可能把同一份文件存成三条记录；现在是一条。

### 修复

- **`RFC` 后面跟数字不再算报告号。** `RFC 1918`、`RFC 2616`、`RFC 5322`、
  `RFC 2119` 是普通技术写作里常见的协议编号，以前每一个都会变成一条引用。
  现在只认带连字符的写法。

测试：30 个文件 / 455 项。

## 0.1.4 — 2026-11-11

Compared with v0.1.3, this release adds labeled PMID/PMCID verification and storage, restores historical arXiv identifiers, and clarifies where captured references are stored versus where exports are written.

### Added

- **Labeled PMID/PMCID recognition.** Before 0.1.4, `PMID: 12345678` and
  `PMCID: PMC1234567` produced no identifier, candidate, or lookup. The tagged
  forms now each create a candidate; unlabeled 6–8 digit numbers remain ignored.
- **PubMed as a fifth registry.** PMID uses PubMed ESummary; PMCID resolves
  through PMC ESearch, PMC ESummary, then the returned PMID. The record supplies
  bibliographic fields to the existing verification path.
- **Optional identifier storage and export.** PMID and PMCID are optional
  `StoredReference` fields; the schema version is unchanged. Identity still
  resolves in the order DOI, arXiv id, ISBN, report number, then title and year,
  and neither PMID nor PMCID takes part in it. BibTeX writes them in `note`;
  RIS writes them as prefixed `AN` rows.
- **Historical arXiv identifiers.** `math.GT/0309136`, `cs/0112017`, and
  `hep-th/9901001` previously returned no result because only modern IDs such
  as `2301.00001` were matched. The historical category whitelist now recognizes
  these forms, preserves their category paths, and avoids matches inside
  unrelated URLs.

### Changed

- **PubMed metadata normalization.** Titles may contain markup or a trailing
  period; markup is removed, whitespace collapsed, and the final period trimmed.
  `Steffen W` is normalized to `Steffen, W` for first-author matching, and the
  year is parsed from `pubdate`. Since `pubtype` mixes publication kinds with
  study designs (for example, `["Comparative Study", "Journal Article", …]`),
  the document type is selected from a publication-kind whitelist rather than
  the first value.
- **Capture-panel wording and layout.** The capture button reads “Capture
  references”; “Export to” names the export directory, not the library at
  `refs/refs.json`. The panel reports how many references were stored. The edit
  page has its own header and save/reset footer, while the list scrolls
  independently so export controls remain reachable.

### Fixed

- **Unresolvable PubMed IDs no longer abort saving.** Previously, entering a
  PMCID in the PMID box could make a URL helper throw and abort verification
  and save. An unresolved identifier now returns an empty lookup instead.

Tests: 30 files / 390 tests.

### 中文

相较于 v0.1.3，本版本新增带标签的 PMID/PMCID 识别与 PubMed 核验，恢复旧式 arXiv 编号支持，并明确区分捕获文献的存储位置与文件导出目录。

### 新增

- **识别带标签的 PMID/PMCID。** 0.1.4 以前，`PMID: 12345678` 和
  `PMCID: PMC1234567` 都无法生成标识符、候选或查询。现在两种带标签的写法都能识别，
  其中任意一个就足以生成候选；没有标签的 6–8 位数字仍会忽略。
- **将 PubMed 纳入第五个注册表。** PMID 通过 PubMed ESummary 查询；PMCID 依次经过
  PMC ESearch、PMC ESummary，再用返回的 PMID 查询 PubMed。记录提供书目字段，并进入
  现有核验流程。
- **可选存储并导出标识符。** PMID 和 PMCID 是 `StoredReference` 上的可选字段，schema
  版本不变。身份仍依次由 DOI、arXiv 编号、ISBN、报告号、题名+年份判定，PMID 与 PMCID
  都不参与。BibTeX 将它们写入 `note`；RIS 将它们写成带前缀的 `AN` 行。
- **识别旧式 arXiv 编号。** `math.GT/0309136`、`cs/0112017` 和 `hep-th/9901001`
  以前无法识别，因为只匹配 `2301.00001` 等新式编号。现在按历史类别白名单识别并保留
  类别路径，也不会把其他 URL 中看似旧式的编号误当成标识符。

### 变更

- **规范化 PubMed 元数据。** 标题可能含标记或尾部句点；现在会去除标记、合并空白并
  删除末尾句点。作者 `Steffen W` 会规范为首作者匹配所需的 `Steffen, W`，年份从
  `pubdate` 解析。由于 `pubtype` 混有出版物类型和研究设计（例如
  `["Comparative Study", "Journal Article", …]`），文献类型改为从出版物类型白名单中
  选择，而不再取第一项。
- **调整捕获面板文案与布局。** 捕获按钮显示为“捕获文献”；“导出到”指向导出目录，不是
  工作区的 `refs/refs.json` 文献库。面板会显示成功存储的文献数量。编辑页有独立的标题栏
  和保存/还原底栏；文献列表独立滚动，导出控件始终可用。

### 修复

- **无法解析的 PubMed 标识符不再中断保存。** 以前在 PMID 输入框中填写 PMCID 可能让
  URL 构造器抛错，进而中断核验和保存。现在无法解析的标识符会返回空查询结果。

测试：30 个文件 / 390 项。

## 0.1.3 — 2026-11-08

The capture panel becomes a real panel, and the reference store survives hosts
that refuse `rename` and `unlink`.

- **The panel opens in the top-right corner**, anchored to the window instead of
  floating over the transcript. It is rendered through a portal into
  `document.body`, so a host container with a `transform` can no longer drag it
  into the corner.
- **Opening a row opens an independent edit page.** The fourteen fields used to
  expand in place and push the list off screen; they now live on their own
  page, grouped into identifiers, bibliography and publication, with a `Back to
  list` link and the focus returning to the row you came from.
- **Entry type is a dropdown** of the seven `REF_TYPES` values. It was a free
  text field, so a typo produced an entry that failed silently at export time.
- **Every row carries a badge** — saved, ⚠ quarantined, skipped, failed — so
  the state is readable without opening anything, and the sub-line shows the
  first author, the year, the venue and, when the check failed, why.
- **The batch header says how many entries it holds**, and a `Refresh list`
  action reloads it.
- **Manual entry reuses the same form.** A skipped row can be completed with
  the full metadata and stored; the old single-purpose form only collected five
  fields and could never satisfy the host's own check.
- **The library is written without `rename` or `unlink`.** Some hosts deny
  both, which left the reference store unable to commit anything at all.
  References now live in immutable versioned snapshots with a newline-delimited
  SHA-256 journal as the commit point, so a half-written file is never visible
  and an interrupted write falls back to the previous commit. A failed write is
  reported instead of being swallowed.
- **Saving from the panel is matched to its own command.** The result is paired
  by command id and exact arguments, so an unrelated command, an error, or an
  unrecognised reply no longer leaves the row claiming it was saved.
- **A stored entry no longer shows a stale reason.** A row that was quarantined
  and later stored kept the old `quarantined` note next to its "saved" badge.

### 中文

捕获面板真正变成了一个面板，文献库也能在禁止 `rename` 与 `unlink` 的宿主上正常落盘。

- **面板开在窗口右上角**，固定在窗口边缘，不再压在对话记录上。它通过 portal 渲染到
  `document.body`，所以宿主里带 `transform` 的容器不会再把它拖到角落。
- **点条目打开独立的编辑页。** 原来十四个字段在列表里就地展开，会把列表顶出视野；
  现在它们在自己的页面上，按标识信息、书目信息、出版信息分成三组，带「返回列表」，
  关闭后焦点回到原来的那一行。
- **条目类型改成下拉框**，七种 `REF_TYPES` 选一。原来是自由文本，打错字会得到一条
  在导出时静默失败的条目。
- **每行都带状态徽章** —— 已入表、⚠ 隔离、跳过、失败 —— 不用展开就知道结果；副行显示
  第一作者、年份、出版物，核验没通过时还带上那句原因。
- **批次标题会写明有多少条**，另有「刷新列表」可以重新载入。
- **手动入表复用同一套表单。** 跳过的条目可以在那里补全元数据后入库；旧的专用表单
  只收五个字段，永远过不了宿主自己的核对。
- **文献库的写入不再依赖 `rename` 与 `unlink`。** 有些宿主两个都禁，文献库因此什么都
  存不进去。现在文献存在不可变的版本快照里，以逐行 SHA-256 校验日志作为提交点：
  写了一半的文件永远不会被读到，中断的写入会退回上一个提交。写失败会明确报出来，
  不再被吞掉。
- **面板里的保存按它自己的那条命令配对。** 结果按命令 id 和精确参数匹配，无关的命令、
  报错、认不出来的回复，都不会再让那一行显示成「已保存」。
- **已入库的条目不再挂旧原因。** 先隔离后入库的行，会在「已入表」徽章旁边继续显示
  `quarantined`。

## 0.1.2 — 2026-11-04

Quarantined references can now be promoted, and the same work can no longer be
stored twice.

- **Promote quarantined entries.** `/refs promote` re-checks each quarantined
  row against Crossref, OpenAlex, arXiv and DataCite and moves only the rows
  that verify. `--ids` limits it to the rows ticked in the panel; `--manual
  --reason=<text>` moves a row without a live check and records `manual` plus
  the reason. A promoted row that already exists in the library replaces it.
- **One work, one record.** Entries are matched by identity (DOI, arXiv id,
  ISBN, otherwise title + year, with Markdown stripped and NFKC case folding),
  so a reference that quarantined first and was captured successfully later
  does not leave a duplicate behind. Exports merge both tables by identity,
  keep the library row, and report how many duplicates were skipped.
- **`remove` and `edit` touch both tables**, so a leftover quarantine copy can
  no longer resurface in an `--include-quarantine` export.
- **No phantom quarantine rows.** A reference already in the library used to be
  reported as `⚠ quarantined` on the next capture while `quarantine.json` stayed
  empty; it now reports "already in the library", and `promote` says the same
  instead of "not in quarantine".
- **Export file names no longer collide.** Two exports in the same minute write
  `refs-…-2.bib`, `refs-…-3.bib` instead of failing on an existing file.
- **Empty capture scope is stated, not silently widened.** If nothing from the
  last capture is still in the library, the export says so instead of writing
  the whole library.
- Panel: the edit command no longer sends `--ids=--ids=…` to the host.

Tests: 25 files / 340 tests.

### 中文

- **隔离条目可以提升了。** `/refs promote` 会重新到 Crossref、OpenAlex、arXiv、
  DataCite 核对，只把核验通过的条目移入主表；`--ids` 只处理面板勾选的行，
  `--manual --reason=<文本>` 不经在线核验直接入库，并记录 `manual` 状态和原因。
  主表里已有同一篇文献时，用新记录替换旧行。
- **同一篇文献只存一份。** 按身份合并（DOI、arXiv ID、ISBN，否则题名 + 年份；
  题名会去掉 Markdown 标记并做 NFKC 小写折叠），先进隔离区、后来捕获成功的文献
  不会再留下重复副本。导出时两张表按身份合并、以主表为准，并报告跳过多少条重复。
- **`remove` 和 `edit` 同时作用于两张表**，隔离区的遗留副本不会在
  `--include-quarantine` 导出里冒出来。
- **不再有幻影隔离记录。** 已在库中的文献再次捕获时曾显示 `⚠ 隔离`，而
  `quarantine.json` 是空的；现在显示「已在库中」，`promote` 也这么说，
  不再报「不在隔离区」。
- **导出文件名不再撞车。** 同一分钟内第二次导出会写成 `refs-…-2.bib`，而不是
  报「cannot overwrite existing」失败。
- **捕获范围为空时如实说明**，不再静默改导整库。
- 面板：编辑命令不再把 `--ids=--ids=…` 传给宿主。

测试：25 个文件 / 340 项。

## 0.1.1 — 2026-11-01

- Activation fix: the plugin loads as an object plugin and no longer imports
  `@deepseek-ai/cordis` at runtime, which made `npm` installs fail with
  `ERR_MODULE_NOT_FOUND`. Capture, verification and export are unchanged.
- 中文：修复启用失败——改为 object plugin，运行时不再 import
  `@deepseek-ai/cordis`；捕获、校验、导出逻辑不变。

## 0.1.0 — 2026-10-31

- First release: capture references from a conversation, verify them against
  Crossref / OpenAlex / arXiv / DataCite, annotate them with the profile model,
  and export BibTeX or RIS.
- 中文：首个版本——从对话捕获文献，到权威来源核对，用当前模型补注解，导出
  BibTeX 或 RIS。
