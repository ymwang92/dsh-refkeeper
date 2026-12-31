# dsh-refkeeper

[English](README.md) · **简体中文**

![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg) [![npm](https://img.shields.io/npm/v/dsh-refkeeper.svg)](https://www.npmjs.com/package/dsh-refkeeper) [![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

**两种用法：** 本仓库既提供 DSH 插件（`npm install dsh-refkeeper`），也提供一个可以接入其他 AI 客户端的 MCP server。Claude Code、Codex/ChatGPT、WorkBuddy、Cursor 与 GitHub Copilot 可以从仓库的插件目录将其安装为插件；Antigravity、Gemini CLI、Claude Desktop 与 VS Code 则在客户端的 MCP 配置中加入一段配置即可。下面分别列出了每种客户端的写法。

长篇研究对话中的引文常散落在不同轮次、工具结果和摘要里。dsh-refkeeper 会从你选定的对话中提取引用，用六个学术注册表核对元数据，并用注册表返回的信息补全条目——完整作者列表、期刊、卷期页、出版社与 DOI，再整理为可追溯的文献条目。可导出 BibTeX、Better BibTeX、RIS、CSL-JSON 或 Zotero CSL-JSON；生成 GB/T 7714、APA 7、IEEE 参考文献表；也可生成 LaTeX/Word 引用宏。报告号可由 DataCite 搜索，ISBN 可由 Open Library 查找图书候选；查询命中不等于核验，仍须通过标题、年份和第一作者三项比对，只有 ISBN 而没有标题的条目仍会进入隔离区。注册表明确不一致的条目也会留在隔离区，不会被当成已核实文献。

![右上角的捕获面板](docs/images/panel.png)

如果这个插件帮你省了时间，欢迎在 GitHub 上点个 Star，它能帮其他人找到这个插件。遇到 Bug 或想加功能，直接开 Issue 就行，中文英文都可以。每条都会看，有价值的会排进 Roadmap。

## 目录

[功能](#功能) · [MCP server](#mcp-server) · [Zotero](#zotero) · [支持的标识符](#支持的标识符) · [支持的引用格式](#支持的引用格式) · [为什么不自己复制](#为什么不自己复制) · [安装](#安装) · [使用](#使用) · [输出示例](#输出示例) · [判定规则](#判定规则) · [数据与隐私](#数据与隐私) · [开发](#开发) · [更新记录](#更新记录) · [许可证](#许可证)

## 功能

- **收集引用**。范围可以是本轮、前 N 轮或整个对话。识别 DOI、arXiv 编号、PMID、PMCID、ISBN、报告号，也识别按 APA、GB/T 7714、IEEE、BibTeX、Vancouver 格式写出的参考文献行。部分历史 arXiv 分类编号（如 `math.GT/0309136`、`cs/0112017`）同样支持。
- **对照注册表核对**。只有标题匹配、年份相差不超过一年、第一作者匹配，并且至少有一个注册表返回了记录，条目才会被接受。注册表有六个：Crossref、OpenAlex、arXiv、DataCite、PubMed，以及 Open Library。
- **用注册表返回的信息补全条目。** 捕获给你的是题名与第一作者；注册表给你其余的
  —— 完整作者列表、期刊或出版社、卷、期与页码，以及 DOI。条目里留下的是注册表
  返回的内容，而不是对话里恰好写了的部分。
- **生成注解**。捕获后，由当前会话使用的模型为每条写四个字段：摘要、与本书稿的关系、一段原文引证、注意事项。引证如果没在对话里逐字出现，会被丢弃。
- **导出**。BibTeX、RIS、单独的 CSL-JSON，或两者（即 BibTeX + RIS）；GB/T 7714、APA 7、IEEE 参考文献表；以及 LaTeX/Word 引用宏。可在面板中粘贴书稿正文，也可通过 CLI 的 `--cite-text` 或 MCP 的 `citationText` 提供正文，按可识别的标识符、LaTeX citekey 或作者-年份引用首次出现顺序排列参考文献表和引用宏。不提供正文或没有可识别引用时，宿主命令和 MCP 都使用标准回退顺序：`addedAt` 升序、规范化标题、原始输入位置（作为最终平局规则）；支持语法与边界见“按书稿正文排序”。导出范围可以是最近一次捕获、你勾选的条目，或整个文献库。PMID 与 PMCID 会一起写进去。
- **审计文献库**。只读报告会汇总主库和隔离区，并检查指定文本中的数字引用是否缺失、未引用或格式错误。
- **说清存到哪里**。捕获完成后，面板会告诉你这次存了多少条、存在工作区的 `refs/refs.json`；下面那个「导出到」是 `.bib`、`.ris`、`.json`、`.txt` 和 `.tex` 的输出目录，不是文献库。

## MCP server

0.3.0 还提供独立 MCP server，包含八个工具：`ref_extract`、`ref_verify`、`ref_export`、`ref_library_list`、`ref_library_get`、`ref_library_save`、`ref_audit` 和 `ref_consistency`。审计工具均为只读；`ref_audit` 汇总本地文献库，`ref_consistency` 检查调用方提供的文本。它不依赖 DSH，并与 DSH 插件共用提取、核验、导出、审计逻辑和 `refs/` 文献库格式；把两边指向同一文献库目录即可共享条目。

MCP `ref_export` 支持 `bibtex`、`bbt-bibtex`、`ris`、`csl-json`、`zotero-csl`、`gbt-7714`、`apa`、`ieee`、`citation-macro` 和 `citation-macro-word`。对 GB/T/APA/IEEE 参考文献表或引用宏传入 `citationText`，即可按可识别的标识符、LaTeX citekey 或作者-年份引用首次出现顺序排列；省略正文或没有可识别引用时，使用标准回退顺序（`addedAt` 升序、规范化标题、原始输入位置）。结构化格式会忽略 `citationText`。仅命令行支持 `both`，表示 BibTeX + RIS。

两种传输方式：供本地客户端使用的 **stdio**（`refkeeper-mcp`），以及 **Streamable HTTP**（`refkeeper-mcp-http`）。stdio 是本地客户端的默认选择。启动 HTTP 服务：

```sh
npx -y --package=dsh-refkeeper@0.3.0 refkeeper-mcp-http --host 127.0.0.1 --port 3001
```

默认地址为 `http://127.0.0.1:3001/mcp`。服务没有鉴权，请保留回环地址默认值；绑定非回环地址会让该网络中可访问的设备调用全部 MCP 工具。网页版 Claude 和 ChatGPT 无法连接 `localhost`，需要公网 HTTPS 端点；托管端点计划在后续版本提供，本版不包含。

MCP server 与 DSH 插件共用文献库格式。可用 `--library <dir>` 或 `REFKEEPER_LIBRARY_DIR` 指定共享目录；`--library` 优先级更高。独立服务默认文献库为 `~/.dsh-refkeeper`（Windows：`%USERPROFILE%/.dsh-refkeeper`）。隐私模式（`REFKEEPER_PRIVATE_MODE=1`）不会发出注册表请求；本地文献库仍可读取，保存均为手动/未经核验。

### 客户端配置

将配置合并到客户端已有的 MCP 配置中，不要覆盖其他服务。stdio 示例均通过 `npx` 固定使用 0.3.0。

**Claude Desktop** — macOS：`~/Library/Application Support/Claude/claude_desktop_config.json`（Windows：`%APPDATA%\Claude\claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "refkeeper": {
      "command": "npx",
      "args": ["-y", "--package=dsh-refkeeper@0.3.0", "refkeeper-mcp"]
    }
  }
}
```

**Claude Code** — 先启动上面的 HTTP 服务，再注册：

```sh
claude mcp add --transport http refkeeper http://127.0.0.1:3001/mcp
```

**Cursor** — `~/.cursor/mcp.json` 或项目级 `.cursor/mcp.json`（根键 `mcpServers`）：

```json
{
  "mcpServers": {
    "refkeeper": {
      "command": "npx",
      "args": ["-y", "--package=dsh-refkeeper@0.3.0", "refkeeper-mcp"]
    }
  }
}
```

**Google Antigravity** — `~/.gemini/config/mcp_config.json`（根键 `mcpServers`）：

```json
{
  "mcpServers": {
    "refkeeper": {
      "command": "npx",
      "args": ["-y", "--package=dsh-refkeeper@0.3.0", "refkeeper-mcp"]
    }
  }
}
```

**Codex / ChatGPT 桌面版** — Codex：将以下配置加入 `~/.codex/config.toml`（或受信任项目的 `.codex/config.toml`）：

```toml
[mcp_servers.refkeeper]
command = "npx"
args = ["-y", "--package=dsh-refkeeper@0.3.0", "refkeeper-mcp"]
```

ChatGPT 桌面版的自定义 MCP server 需在界面中配置公网 HTTPS 地址，例如 `https://<public-host>/mcp`，无法连接此回环服务；Claude 网页版同样需要 HTTPS。

**VS Code** — 添加到工作区 `.vscode/mcp.json`：

```json
{
  "servers": {
    "refkeeper": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "--package=dsh-refkeeper@0.3.0", "refkeeper-mcp"]
    }
  }
}
```

**Gemini CLI** — 先启动上面的 HTTP 服务，再运行：

```sh
gemini mcp add --transport http refkeeper http://127.0.0.1:3001/mcp
```

**WorkBuddy** — `~/.workbuddy/connectors/default/mcp.json`（根键 `mcpServers`）：

```json
{
  "mcpServers": {
    "refkeeper": {
      "command": "npx",
      "args": ["-y", "--package=dsh-refkeeper@0.3.0", "refkeeper-mcp"]
    }
  }
}
```

### 作为插件安装

在客户端安装市场插件，即可接入本仓库提供的 MCP server：

- **Claude Code：** `claude plugin marketplace add ymwang92/dsh-refkeeper`
- **Codex / ChatGPT：** 请工作区管理员导入 GitHub 仓库 `https://github.com/ymwang92/dsh-refkeeper`。
- **WorkBuddy：** `/plugin marketplace add ymwang92/dsh-refkeeper`
- **Cursor：** 运行 `/add-plugin`，或从 Cursor 的 marketplace 导入此仓库。
- **GitHub Copilot：** 在客户端的插件界面中添加本仓库（`https://github.com/ymwang92/dsh-refkeeper`），然后安装 `refkeeper`。Copilot 读取的插件目录是仓库中的 `.github/plugin/marketplace.json`。

VS Code 不走插件目录，请按上面的说明通过 `.vscode/mcp.json` 配置。

这些市场插件会通过 `npx` 从 npm 下载 `dsh-refkeeper`，因此安装前必须先在 npm 发布对应版本。CI 会同时校验市场清单与 npm 包的版本。

## Zotero

可将本地 Refkeeper HTTP 服务作为 Zotero 搜索翻译器使用：

1. 运行 `npx -y --package=dsh-refkeeper@0.3.0 refkeeper-mcp-http` 启动服务。默认 MCP 地址为 `http://127.0.0.1:3001/mcp`。
2. 将 [`zotero/Refkeeper.js`](zotero/Refkeeper.js) 复制到 Zotero 的 translators 目录（macOS：`~/Zotero/translators/`）。
   该翻译器随 npm 包分发，`npm install dsh-refkeeper` 后它位于 `node_modules/dsh-refkeeper/zotero/Refkeeper.js`。
3. 在 Zotero 中选择 **新建条目 → 由标识符查找**，输入 DOI 或 ISBN。Zotero 会查询本地 Refkeeper 服务并添加匹配条目。

BibTeX citekey 支持两种策略：

- **`legacy`（默认）：** 与旧版导出行为逐字节保持一致。省略 `citekeyStrategy` 即使用此策略。
- **`better-bibtex`：** 使用 Better BibTeX 默认公式 `auth.lower + shorttitle(3,3) + year`。使用 MCP 导出时，在 `ref_export` 调用中将 `citekeyStrategy` 设为 `better-bibtex`；省略该参数则使用 `legacy`。

## 支持的标识符

| 标识符 | 格式示例 |
| --- | --- |
| DOI | `10.1002/joc.1688`；`https://doi.org/10.1002/joc.1688` |
| arXiv | `2401.01234`、`arXiv:2401.01234v2`、`https://arxiv.org/abs/2401.01234v2`；旧式 `math.GT/0309136`、`arXiv:math.GT/0309136v2` |
| 带标识符的链接 | `https://arxiv.org/format/2401.01234`、`https://doi.org/10.1002/joc.1688`、`https://www.biorxiv.org/content/10.1101/2020.01.01.123456` |
| PubMed | `PMID: 12345678`；`PMCID: PMC1234567` |
| ISBN | ISBN-10 `0-306-40615-2`；ISBN-13 `978-0-306-40615-7` |
| 报告号 | `NUREG-1234`；`PB123456`；`NACA 1234`；`NTRS 123456`；`AD-A123456`；`DOE/BR-123456`；`NASA/TM-2020-12345`；`EPA-600/R-14/001`；`RFC-9110` |
| 图书标识符 | LCCN `81001630`（`https://lccn.loc.gov/81001630`）；OCLC `9264983`（`https://www.worldcat.org/oclc/9264983`）；Open Library `OL4256224M`（`https://openlibrary.org/books/OL4256224M`） |

PMID 和 PMCID 必须带标签。没有标签的 6–8 位数字（如 `20240101`）会被忽略，避免误识别日期或样本号。查询按标识符选择来源：DOI 查询 Crossref、DataCite 和 OpenAlex；arXiv 编号查询 arXiv；PMID 查询 PubMed；PMCID 使用 PMC 搜索/交叉解析；ISBN 查询 Open Library；报告号查询 DataCite。只有题名时查询 Crossref、OpenAlex 和 arXiv。并发查询的来源最多为三个。例如，在对话中附上图书的 [Open Library 页面](https://openlibrary.org/books/OL4256224M)，该标识符会随候选写入文献记录，但链接本身不会核实图书。

## 支持的引用格式

以整行文字贴进来的引用（而不是标识符）同样能被解析。
GB/T 解析支持期刊、会议（`[C]//`）、图书、报告、学位论文（`[D]`、`[D/OL]`）和在线期刊（`[J/OL]`）格式，也支持常见中文标点。还可离线解析调用方粘贴的 EndNote 标签式、RefWorks 标签式，以及知网/万方字段式记录。提取只处理调用方明确提供的文本：不会读取 DSH 会话历史，不会查询知网、万方或维普，也不会自动翻译。

| 格式 | 示例 |
| --- | --- |
| APA | `Smith, J. (2020). A study of something. Journal of Testing, 12(3), 45-67.` |
| GB/T 7714 | `张三, 李四. 一种标题很长的中文文献标题测试用例[J]. 某某学报, 2020, 12(3): 45-67.` |
| IEEE | `[1] A. Smith, "A titled paper," Journal of Testing, vol. 12, no. 3, pp. 45-67, 2020.` |
| BibTeX | `@article{key, title = {A Study}, author = {Smith, John}, year = {2020}, doi = {10.1000/x}}` |
| Vancouver | `1. Smith J, Doe A. A study of something. Journal of Testing. 2020;12(3):45-67.` |

BibTeX 条目可以一次贴很多条 —— 一段消息里的几个块会被读成几条引用。
`@string` 宏会被展开，花括号会配对，所以 `title = {A {DNA}-based method}`
会作为一条完整的题名进来；没有题名的条目会被跳过，不会存成空条目。

标准号不是文献。`ISO 9001`、`GB/T 12345`、`RFC 1918` 只被当成文本，不会成为
条目 —— 研究对话里提到它们的次数远多于引用它们的次数。真正的报告号
（`NACA 1234`、`NTRS 123456`、`DOE/BR-123456`、`NASA/TM-2020-12345`、
`RFC-9110`）则会。

## 只有一个按钮

界面上只多了一样东西：输入框工具行里的 `❝ 引用`，就排在「工作区内修改」和模型选择器旁边。没有侧栏、没有工具栏、没有常驻浮层。点一下才在窗口右上角展开捕获面板，关掉就恢复原样。

![输入框工具行里的「引用」按钮](docs/images/composer.png)

## 为什么不自己复制

三篇文献，手动复制就好。多了以后容易出错：一个 DOI 在工具结果里，一条 APA 在摘要里，还有一篇是两轮前只提过名字的。

让模型直接生成 `.bib` 更快，但模型会编页码、DOI 和作者顺序，这类错误往往到投稿前才被发现。

| | 手动复制 | 让模型生成 `.bib` | 本插件 |
| --- | --- | --- | --- |
| 条目从哪来 | 自己往回翻 | 模型的记忆 | 从你选定的对话里解析 |
| 元数据是否核对 | 没有 | 没有 | Crossref、OpenAlex、arXiv、DataCite、PubMed、Open Library |
| 核对不通过时 | 无 | 照样保留 | 移入 `refs/quarantine.json`，不参与导出 |
| 编造的页码、DOI、作者 | 无 | 可能出现 | 字段取自注册表记录；无依据的字段留空 |
| 为什么稿子里有这篇 | 丢失 | 丢失 | 注解加一句原文引证 |
| 同一份库导出两次 | 无 | 不保证一致 | 字节相同；条目排序、citekey 稳定 |
| 没有引用过的文献 | 不会带入 | 会被带入 | 默认排除；工具输出不算引用 |

## 安装

在 DSH 打开**设置 → 插件 → 添加插件**，输入 `dsh-refkeeper`。这个包已发布到 npm，一步装好，不跑构建（tarball 里带 `lib/`）。在当前 profile 启用后重载。

想跟随仓库更新而不是锁定发布版，就在同一个输入框里填 Git 地址 `https://github.com/ymwang92/dsh-refkeeper`；仓库里也提交了 `lib/`，同样不需要构建。

如果要在不依赖 DSH 宿主 API 的环境中使用纯引用处理逻辑，可从 `dsh-refkeeper/core` 导入，例如：`import { extractIdentifiers } from 'dsh-refkeeper/core'`。

### 配置

注册表核验默认使用内置端点，无需 API key。在 `refs/settings.json` 中，`registryBaseUrls` 可覆盖 Crossref（`api.crossref.org`）、DataCite（`api.datacite.org`）、OpenAlex（`api.openalex.org`）、arXiv（`export.arxiv.org`）、PubMed（`eutils.ncbi.nlm.nih.gov`）和 Open Library（`openlibrary.org`）的基础 URL；对应的映射键为 `crossref`、`datacite`、`openalex`、`arxiv`、`pubmed` 和 `openlibrary`。同一文件还支持可选的 `mailto` 联系地址，用于注册表请求。面板会显示各端点使用的是默认值还是自定义 URL。只接受 HTTP(S) 端点；无效值会显示警告并被忽略，不会阻止捕获。

隐私模式为可选开启，由 `refs/settings.json` 中的 `privateMode` 控制。开启后，捕获、`ref_verify`、`/refs verify`、重新核验和非手动提升均**不会向注册表发出请求**。捕获的文献会作为手动条目保存，并明确标记为**未经核验**；需要时可手动确认，或使用 `--manual` 提升。注解仍使用当前会话所选模型。

面板中的「导出到」路径保存在 `refs/settings.json`，必须位于当前会话工作区内；文献库仍固定在 `refs/refs.json`。

#### 多语种元数据别名

可选的本地文件 `refs/aliases.json` 与 `refs/refs.json` 并列，放在 DSH 工作区或 MCP 文献库目录的 `refs/` 下。它与 `refs/settings.json` 分开，且只读：Refkeeper 不会创建或回写此文件。

```json
{
  "version": 1,
  "titles": { "中文题名": "English title" },
  "authors": { "张伟": ["Zhang, Wei", "Wei Zhang"] },
  "containers": { "中文期刊名": "Journal Name" }
}
```

`titles`、`authors`、`containers` 三个分区都可单独省略；缺失的分区按空映射处理。根结构或版本无效，或某个已提供的分区不是对象时，整个文件按空映射处理；非法条目会被忽略。每个分区都把一种写法映射到一个字符串或字符串列表；映射双向生效。查找键会按 Unicode NFKC 规范化、折叠连续空白并忽略大小写。标题和首作者的别名会扩展核验比对；主标题含 CJK 字符时，注册表检索可以使用已知的非 CJK 标题写法。`containers` 分区可记录出版物别名，但三项核验结论仍依据标题、年份和首作者。作者别名遵循现有姓名解析规则：使用 `Family, Given`（如 `Zhang, Wei`）或 `Given Family`（如 `Wei Zhang`）。不要写成无逗号的姓在前形式 `Zhang Wei`；它不会被解析为姓氏 `Zhang`。下一次 MCP `ref_verify` 或 `ref_library_save`（`verifyFirst=true`）会读取当前文件，无需重启服务器。不会自动翻译，也不会读取会话/对话历史；别名不会改变正文引用排序或导出结果。非隐私模式下，所选检索标题（可能来自别名）会像其他核验查询一样发送给公共注册表；隐私模式会阻止注册表请求。

## 使用

1. 打开引用过文献的那个对话，点开输入框上方的捕获面板。
2. 选择范围，点**捕获文献**。
3. 面板会列出哪些已入库、哪些进了 ⚠ 隔离区。取消勾选这次不需要的条目。
4. 选择一种或多种导出格式，点**导出本次捕获**。

扫描预算截断捕获时，命令和面板会说明保留了最新的完整消息（合计 N 个字符），更早的内容未纳入；保存的批次也会保留截断标记和扫描字符数。

CSL-JSON 导出包含标准 CSL 书目字段，但不包含 Refkeeper 的核验状态，因此无法在导出文件中区分已核验条目与手动条目；如需保留该状态，请留存带注解的记录。

#### 按书稿正文排序

正文省略或没有可识别引用命中时，参考文献表和引用宏使用标准回退顺序：`addedAt` 升序、规范化标题、原始输入位置。通过 CLI 的 `--cite-text=<正文>` 或 MCP 的 `citationText` 提供正文并识别到引用后，会把标识符（如 DOI、PMID、arXiv、ISBN、URL）、LaTeX citekey 和作者-年份引用按首次出现顺序合并排序；未命中文献按同一回退顺序追加。

LaTeX 匹配支持 `\cite`、`\citep`、`\citet`、`\citealp`、`\citeauthor`、`\citeyear`、`\nocite`，包括带 `*` 的变体，以及 1–2 个可选 `[...]` 参数；花括号内逗号分隔的 key 按书写顺序处理，`\nocite{*}` 忽略。citekey 区分大小写，按 `legacy`、`better-bibtex`、`unicode` 三种策略生成的 key 并集做精确匹配；冲突后缀遵循导出时生成顺序，映射到多个文献的歧义 key 会忽略。策略优先级为：显式 `--citekey`（CLI）或 `citekeyStrategy`（MCP）> 已保存/配置策略 > 格式默认值。没有显式或已保存/配置策略时，`citation-macro`、`citation-macro-word` 和 `zotero-csl` 的格式默认值为 Unicode，其他格式默认 legacy。

作者-年份匹配支持 `(Smith, 2020)`、`(Smith & Jones, 2020)`、`(Smith et al., 2020)` 等括号形式、`Smith et al. (2020)` 等叙述形式、同一括号内以分号分隔的多条引用，以及 `2020a`/`2020b` 后缀。同一首作者和年份对应多篇文献时会跳过、不猜。裸编号 `[1]`、`[2-5]`，带前缀的括号（如 `(e.g., Smith et al., 2020)`）和带页码定位的括号（如 `(Smith et al., 2020, p. 12)`）不支持。BibTeX、Better BibTeX、RIS、CSL-JSON、Zotero CSL-JSON 五种结构化导出忽略正文；`--format=both` 仍表示 BibTeX + RIS，不能与其他 `--format` 值混用。

同样的事情用命令：

```text
/refs capture --scope=all --save
/refs export --format=both
/refs export --format=csl-json
/refs export --format=gbt-7714 --cite-text="书稿中首次提到 10.1234/example。"
/refs export --format=citation-macro-word --cite-text="书稿中首次提到 10.1234/example。"
```

中英双语生成示例、重新生成说明和真实 stdio MCP 操作记录见[示例指南](docs/examples/README.md)与[MCP 演示](docs/demo.md)；公开开发方向见[路线图](ROADMAP.md)。

文件写在会话工作区的 `refs/` 目录下。BibTeX 使用 `.bib`，RIS 使用 `.ris`，CSL-JSON 与 Zotero CSL-JSON 使用 `.json`，参考文献表使用 `.txt`，LaTeX 引用宏使用 `.tex`，Word 引用宏使用 `.txt`。要导出到别处，在面板里粘贴一次文件夹路径即可，之后记在 `refs/settings.json` 里。会话工作区之外的文件夹会被拒绝，因为宿主只允许写入工作区内。

## 输出示例

`refs/annotated.md` 是给人看的版本：

```markdown
### Physiographically sensitive mapping of temperature and precipitation across the conterminous United States

- Daly, C.; Halbleib, M.; Smith, J. I. et al. · 2008 · International Journal of Climatology 28 15 2031-2064 · DOI [10.1002/joc.1688](https://doi.org/10.1002/joc.1688)
- verification: **verified** 3/3 · crossref, openalex

> **Summary** — PRISM 插值：基于台站数据并做地形调整，生成美国本土的气温与降水格点。
> **Why it matters** — 第 3 节 800 m 气候常年值所用的数据集。
> **Evidence** — "we use the PRISM 800 m normals (Daly et al., 2008) as the baseline for the downscaling."
```

对应的 BibTeX 条目：

```bibtex
@article{daly2008physiographically,
  author = {Daly, C. and Halbleib, M. and Smith, J. I. and Gibson, W. P. and Doggett, M. K.},
  title = {Physiographically sensitive mapping of temperature and precipitation across the conterminous United States},
  journal = {International Journal of Climatology},
  year = {2008},
  volume = {28},
  number = {15},
  pages = {2031--2064},
  publisher = {Wiley},
  doi = {10.1002/joc.1688},
  url = {https://doi.org/10.1002/joc.1688},
  abstract = {PRISM interpolation: temperature and precipitation grids ...}
}
```

对话里没写卷、期、页码、出版社或语言时，这些字段从注册表记录补齐。对话和注册表都没有依据的字段不写进文件。

## 判定规则

```text
对话文本
   │  标识符：DOI、arXiv 编号、带标签的 PMID/PMCID、ISBN、报告号、LCCN、OCLC、Open Library ID
   │  参考文献行：APA、GB/T 7714、IEEE、BibTeX、Vancouver
   ▼
候选条目 ──► 按标识符选择来源
                 DOI：Crossref / DataCite / OpenAlex · arXiv：arXiv
                 PMID：PubMed · PMCID：PMC 搜索/交叉解析
                 ISBN：Open Library · 报告号：DataCite
                 只有题名：Crossref / OpenAlex / arXiv
                 （并发查询的来源最多为三个）
   │
   ├─ 接受条件：标题匹配 · 年份相差 ±1 · 第一作者匹配
   │             且至少一个注册表返回记录
   ├─ 接受 ──► refs/refs.json        （verified）
   └─ 拒绝 ──► refs/quarantine.json  （⚠，保留可见，默认不导出）
```

还有第三种状态 `unverified`，用于注册表连不上的情况：条目留在库里，之后可以重试。网络故障不能说明引文有错。`quarantined` 则是注册表有应答、但结论不一致。

## 注解

四个字段：`summary`、`relevance`、`evidence`、`caveats`。捕获后由当前 profile 的默认模型根据提到这篇文献的对话行生成。提示词和解析层都拒绝描述「信息缺失」的句子（例如「摘录未提及本文」），这类内容存为空字符串，导出时整个字段省略，因此 BibTeX 里不会出现空的 `note`，RIS 里不会出现空的 `N1`。

模型调用每次捕获一次，上限 60 秒，最多覆盖 12 条。超出预算的条目、或当前没有可用模型的捕获，只保留书目字段，捕获结果会说明跳过注解的原因。`ref_save` 工具仍然接受你自己写的注解，已有的用户注解不会被覆盖。

## 中文文献

GB/T 7714 格式的参考文献行与 APA、IEEE、BibTeX、Vancouver 一起解析。调用方提供的 EndNote、RefWorks 标签式记录，以及从知网或万方粘贴的字段式记录也会在本地解析。中文标题按字符二元组与注册表记录比对（Dice ≥ 0.90），而不是按词元，否则罗马化的记录永远对不上。`language` 字段会写进两种导出格式。

中文期刊在开放注册表里的元数据很少。CNKI、万方、维普的链接只用于提取标识符，不作为注册表查询。中文条目需要手工修正的地方会比有英文 DOI 的文献多。

## 面板

![捕获面板的列表视图](docs/images/panel.png)

| 控件 | 作用 |
| --- | --- |
| 范围 | 本轮、前 N 轮、整个对话 |
| 捕获文献 | 捕获、核对、生成注解并入库；结果列出保存了哪些、哪些进了隔离区 |
| 存储位置 | 列表上方那行说明这次存了多少条、存在工作区的 `refs/refs.json` |
| 每条前的复选框 | 决定下一次导出包含哪些条目；已入库的默认勾选，⚠ 的默认不勾 |
| 徽章 | 一眼看出这条的状态：已入表、⚠ 隔离、跳过、失败 |
| 副行 | 第一作者 · 年份 · 出版物，以及没通过时的那句原因 |
| 点条目 | 打开独立的编辑页，不挤在列表里 |
| 编辑页的三组字段 | 标识信息（条目类型、DOI、arXiv ID、PMID、PMCID、ISBN、报告号、LCCN、OCLC、Open Library ID、URL）、书目信息、出版信息 |
| 图书链接标识符 | LCCN、OCLC 和 Open Library ID 现在会显示在标识信息组中，并可编辑后写回文献记录。 |
| 条目类型 | 七种类型的下拉框；自由文本会在导出时静默失败 |
| 手动入表 | 跳过的条目可以在这里补全元数据后入库 |
| 导出格式 | BibTeX、Better BibTeX、RIS、CSL-JSON、Zotero CSL-JSON、GB/T 7714、APA 7、IEEE 或 LaTeX/Word 引用宏 |
| 导出到 | `.bib`、`.ris`、`.json`、`.txt` 和 `.tex` 的输出目录；留空表示 `refs/exports/` |
| 导出本次捕获 | 写出勾选的条目 |
| 导出全部文献 | 写出整个文献库 |

列表自己会滚：面板是固定的头尾加中间滚动的一列，文献再多，导出按钮也一直够得着。

点开一条是独立的编辑页，字段按标识、书目、出版分成三组：

![编辑文献页面](docs/images/panel-detail.png)

## 命令

| 要做的事 | 命令 |
| --- | --- |
| 先看对话里引用了什么，不写入 | `/refs capture --scope=all --dry-run` |
| 捕获并入库 | `/refs capture --scope=lastN --turns=5 --save` |
| 核对一条 | `/refs verify --doi=10.1002/joc.1688` |
| 查看文献库 | `/refs list [--quarantine]` |
| 补齐卷、页码、出版社 | `/refs enrich [--quarantine]` |
| 提升已核验的隔离条目 | `/refs promote [--ids=<payload>]` 或 `/refs promote --manual --reason=<text>` |
| 修改一个字段 | `/refs edit --id=<id> --payload=<base64url(json)>` |
| 删除条目 | `/refs remove <id\|doi\|arxiv>...` 或 `/refs remove --all --yes` |
| 导出 | `/refs export [--format=bibtex\|bbt-bibtex\|ris\|csl-json\|zotero-csl\|gbt-7714\|apa\|ieee\|citation-macro\|citation-macro-word\|both] [--cite-text=<正文>] [--all] [--ids=...] [--out=path]` |
| 设置导出文件夹 | `/refs dir --set=<base64url(path)>` 或 `/refs dir --clear` |

<details>
<summary>完整命令列表</summary>

```text
/refs                                                     查看捕获状态
/refs capture [--scope=turn|lastN|all] [--turns=N] [--save] [--dry-run] [--include-tools]
/refs verify --doi=... | --arxiv=... | --title=... [--json]
/refs save --json='{...}'
/refs list [--limit=N] [--quarantine]
/refs edit --id=<id> --payload=<base64url(json)>
/refs enrich [--quarantine]
/refs promote [--ids=<payload>] [--manual --reason=<text>]
/refs remove <id|doi|arxiv>... [--quarantine]
/refs remove --all --yes [--quarantine]
/refs export [--format=bibtex|bbt-bibtex|ris|csl-json|zotero-csl|gbt-7714|apa|ieee|citation-macro|citation-macro-word|both] [--cite-text=<正文>] [--out=path] [--include-quarantine]
/refs export [--ids=id,id] [--choose-dir] [--all]
/refs dir [--set=<base64url(path)>|--clear]
```

`/refs promote` 会通过实时注册表重新核验隔离区条目，只迁移状态为 `verified` 的条目。`--ids` 把范围收窄到面板里勾选的那几条，隔离行上的两个按钮就是发它：`重新核验` 走实时校验，`人工确认入表` 直接迁入并记下 `manual` 状态与理由。若迁入的条目主表里已有同一条，会用新结果替换旧行，而不是留下旧记录。

不带 `--save` 时，`/refs capture` 只预览候选。导出默认只导最近一次捕获，加 `--all`
导出整个库。较长的 id 用 base64url 传输，因为真实 id 里含空格、`<>`、`;` 和括号。

`--cite-text` 适用于 GB/T 7714、APA 7、IEEE 参考文献表及 LaTeX/Word 引用宏；会按书稿正文中可识别的标识符、LaTeX citekey 或作者-年份引用首次出现顺序排列列表和宏。没有可识别匹配时，使用标准回退顺序：`addedAt` 升序、规范化标题、原始输入位置。支持语法与边界见上文“按书稿正文排序”。`--format=both` 是 BibTeX + RIS 的简写，不能与其他 `--format` 值混用。

同一篇文献不会在两处各存一份：先因故障进隔离区、后来捕获成功的条目会按身份
（DOI、arXiv id、ISBN 或标题加年份）合并成一条；`remove` 与 `edit` 会同时作用于
两张表，避免旧副本在 `--include-quarantine` 导出时重新出现。

</details>

## 工具

| 工具 | 用途 |
| --- | --- |
| `ref_capture` | 从对话里收集候选文献 |
| `ref_verify` | 对照注册表核对一个标识符或标题 |
| `ref_save` | 保存一条文献，可附带自己写的注解 |
| `ref_export` | 将传入文献渲染为 BibTeX、Better BibTeX、RIS、CSL-JSON、Zotero CSL-JSON、GB/T 7714、APA 7、IEEE 或 LaTeX/Word 引用宏；`citationText` 按可识别标识符、LaTeX citekey 或作者-年份引用首次出现顺序排列列表/宏，结构化格式忽略此参数 |
| `ref_ping` | 报告哪些宿主服务和注册表可用 |

## 文件

```text
refs/refs.json          已接受的文献，含注解
refs/quarantine.json    ⚠ 未通过核对的条目
refs/last-capture.json  最近一次捕获的结果，也是默认导出范围
refs/settings.json      记住的导出文件夹
refs/annotated.md       阅读版：记录、核对结论、注解
refs/exports/           默认导出目录
```

都是普通 JSON 和 Markdown，可以和稿子一起提交、一起对比。

## 限制

- 不能替代 Zotero。跨年份的个人文献库（PDF、样式、同步）该用 Zotero。这个插件管的是一篇稿子的引用，来源是一段对话。
- 不读 PDF。所有信息来自对话文本和注册表。
- 导出受宿主沙箱限制，只能写进会话工作区。
- 每次捕获会调用一次模型（上限 60 秒），最多为 12 条生成注解。
- 中文期刊的注册表元数据稀疏，见上文。

## 数据与隐私

- 默认情况下，注册表核验会将文献标题及核验所需的可用标识符发送到相关的配置端点：Crossref、DataCite、OpenAlex、arXiv、PubMed 和 Open Library。每个来源都可单独配置基础 URL；请求会附带可选的 `mailto` 联系地址。
- 隐私模式需主动开启；开启后，捕获、`ref_verify`、`/refs verify`、重新核验和非手动提升都不会产生任何注册表出站请求，因此不会发送标题或标识符。捕获仍会将条目作为手动记录保存，并标记为**未经核验**；仍可手动确认或使用 `--manual` 提升，但不会声称这些文献经过注册表核对。
- 成功解析的注册表响应会按工作区/文献库分别缓存，最多保留 10 分钟、最多 512 条，路径为 `refs/cache/registry-lookups.json`；过期记录不会复用。隐私模式不会读取或写入缓存。
- 注解使用会话里已经配置的模型，插件本身不持有 API key。没有埋点。文献库就是一个本地文件。

## 开发

```sh
npm ci
npm test          # vitest
npm run typecheck
npm run build     # tsdown 打包宿主、公共 core 和 MCP 入口，再打客户端 bundle
```

`tsdown` 会清空 `lib/`，所以客户端 bundle 要在它之后执行。需要 Node 22 或更高版本。

## 更新记录

每个版本改了什么、为什么改，记在 [CHANGELOG.md](CHANGELOG.md)。

## 许可

项目采用 MIT 许可。stdio 与 Streamable HTTP MCP 服务使用 `@modelcontextprotocol/server`（Apache-2.0）；另请查看依赖包附带的 Apache-2.0 许可证与 NOTICE。详见 [LICENSE](LICENSE)。
