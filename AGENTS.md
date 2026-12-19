# dsh-refkeeper — 代理工作说明

本文件是给任何在本仓库干活的代理（人或模型）看的入口。**只写不能违反的规则与当前待办。**
每轮验收的详细记录在 [`docs/verification-log.md`](docs/verification-log.md)（历史附件，不是工作说明）。

## 工程纪律

这几条不是客套话，**每一条都对应本项目已经踩过的坑**。

1. **先查根因，再改代码。** M1 的 `rename` EPERM 花了五轮才定位，实际只要在宿主进程里加一行
   `console.error` 读 errno 就能拿到。**先复现、先拿到错误原文，再动手。**
2. **区分源码缺陷与工具/部署故障。** 本机 DSH 的 macOS `sandbox-exec` 根本不可用
   （见「已知宿主侧问题」第 1 条）—— 那是环境问题，不是插件问题。不要为了绕过环境去改产品代码。
3. **复用已验证的组件与既有流程。** M1 自己重写了一套原子写，而 DSH 已发布同语义的
   `@deepseek-ai/dsh-atomic-write`（在 `app.asar` 里，可读）。动手前先搜一遍宿主有没有现成实现。
4. **避免投机性的抽象、配置与 fallback 系统。** 降级路径应该是「主路径失败时才走」，
   而不是「无条件走降级」—— 后者让所有机器都为只有个别环境才存在的问题付代价。
5. **外科手术式改动。** 每批的授权文件清单写死在下面，越界就停下来报告，不要自行扩大范围。
6. **给观察到的失败加针对性回归测试。** 客户端逻辑目前零测试覆盖（见「当前待修」P4），
   这是 P1/P2 两个缺陷漏网的直接原因。
7. **保留无关的未提交文件与 Git 历史。** 本仓库里 `dev/gui-fill.*` 曾被误删。
   不碰不在任务范围内的文件，不 amend 已有提交。
8. **未经明确授权不得改动生产安全控制。** DSH 的「文件权限」设置是安全控制；
   临时提权（例如切 `danger-full-access`）必须先问用户。
9. **明确成功判据，验证后即停。** 「M1 完成」被连续声称过，实测仍有 15 个测试挂。
   **不要在判据未达成时宣布完成。**
10. **初次方案失败时重新评估假设，而不是不断叠加 workaround。** 隔离 HOME 的位置试过三个；
    每次失败都要问「我原来的假设错在哪」。
11. **交接的每个数字都必须可复现。** 自报过的「351 全过」「基准 0.307ms」都不可复现；
    贴命令 + 贴原始输出，不要只贴结论。
12. **★ 改了面板就必须附真机截图，代码审查不算验收 ★** 面板没有渲染测试，
    `src/client.tsx` 无法在 vitest 里 import（React 类型冲突），**单元测试覆盖不到
    「某个字段有没有真的出现在界面上」**。2026-11-10 存储层那轮加了 PMID / PMCID 的
    字段与草稿，**却忘了写进 `groupDefinitions` 的 identifiers 组** —— 存储与导出都对，
    **但面板上根本没有那两个输入框**，代码读起来毫无破绽，**只有截图能发现**。
    **验收面板改动时：起 web 实例 → 造一条能触发该分支的记录 → 截列表视图与编辑页
    → 逐项对照。** 截图流程见「在这台机器上起 DSH web 实例的三条坑」。
13. **★ 宿主沙箱会让「删除」失败，让 `mkdir` / `rm` 的结果被吞 ★**
    `unlink` 一律 EPERM（改用 `mv` 挪走）；`ls f && echo 在 || echo 已删` 会误报
    —— `ls` 失败就走 `||` 分支。**判断文件在不在，用 `test -e` 单独看退出码。**
13. **★ 提交只署仓库主人，不加 co-author trailer ★** 2026-11-21 有一次提交带了
    `Co-Authored-By: Claude Opus 4.8`，而 Claude 从未参与这个项目 —— 那是一个写错的署名。
    GitHub 会把 trailer 计入 Insights → Contributors，于是仓库凭空多出一个贡献者，
    点进去却没有任何 commit（contributors 图统计 co-author，commits 页只按 author 过滤）。
    **本仓库的所有提交只署 `ymwang92`，不写 `Co-Authored-By`、不写 `Generated with`。**
    AI 参与的过程记在提交说明与本文件里就够了，不必在 GitHub 上留一个假身份。

## 当前任务：捕获面板 UI 改版

**不要重新设计方案。** 已批准的实施稿在 [`docs/ui-polish-plan.md`](docs/ui-polish-plan.md)，
视觉对照在 [`docs/ui-mockup.html`](docs/ui-mockup.html)（浏览器直接打开，左图 B2 目标 / 右图 B3 目标）。
**先完整读它们，再动手。**

### 已定决策（不可推翻）

| # | 决策 | 结论 |
|---|---|---|
| D1 | JSX 写法 | esbuild **经典转换**（`jsx: 'transform'` + `jsxFactory: 'React.createElement'`）。产物里不得出现 `react/jsx-runtime` |
| D2 | 面板宽度 | **420px**，列表视图与详情视图统一 |
| D3 | 「选择文件夹」按钮 | **不做**。禁止任何 picker 通路 |
| D4 | 跳过条目 | 保留**「手动入表」**入口，走 `/refs save --payload=…` |
| D5 | `src/ui/authors.ts` | **保留并接线**，不删 |

### 硬约束

1. **宿主命令协议一字不改**；`src/core/`、`src/host/`、`src/store/`、`src/export/`、`src/verify/`、`src/index.ts` 一行不碰。
2. `src/client.tsx` 的 `import * as React from 'react'` **必须留着** —— 经典转换依赖 `React.createElement` 这个标识符。
3. 新 UI 模块**只许**被 `src/client.tsx` 引用。不得被 `src/index.ts` 引用，否则 `react/jsx-runtime` 会被打进 Node 侧 bundle。
4. 路径输入框的 `onChange` **只能 setState**；宿主往返必须由显式按钮点击触发。见实施稿 §3.3。
5. **不得**发出 `/refs dir --choose` 或 `/refs export --choose-dir`；不得新增任何目录枚举 UI。
6. `lib/client.js` 是 **git 跟踪的产物**。改完必须 `npm run build` 并提交，否则 npm 用户装到的是旧界面。
7. 宿主命令协议不新增子命令。D4 用的 `/refs save` 是宿主**已有**的（`STORE_SUBCOMMANDS` 已含 `save`）。

### 执行节奏

按实施稿 §5 的 **B1 → B2 → B3** 三批推进，每批独立可验证、可回滚。
每批结束必须全过下面这几条，提交后再进下一批：

```
npm run typecheck                                  # 0 error
npx vitest run --maxWorkers=1                      # 确定性全量门禁，全过
npm run build && node --check lib/client.js        # 通过
grep -c "jsx-runtime" lib/client.js                # → 0
grep -c "choose"     lib/client.js                 # → 0
```

**Vitest 全量门禁口径**：统一用 `npx vitest run --maxWorkers=1` 做确定性验收。默认并行运行是
负载敏感的性能观察：并发压力用例在机器满载时可能超过 5 秒测试线，**不能据此判定功能失败，
也不要为压掉这些负载超时去调测试 timeout**；性能结果单独记录。

外加实施稿 §6.2 的 GUI 实证（V1–V12），截图留档。

## 当前阶段：**0.1.6 已发布**

| 产物 | 状态 |
|---|---|
| GitHub main | `0e49d73` 已推送 ✓ |
| GitHub Release | `v0.1.6`，附件 `dsh-refkeeper-0.1.6.tgz` ✓ |
| npm | `dsh-refkeeper@0.1.6`，`latest` tag ✓；已用本地 tarball 装进 desktop profile 验证；registry 版待验 |
| README | 中英双份，npm 页面渲染 tarball 里的 `README.md`（无需手动同步）✓ |

**发布要点（下次复用）**：
- `.tgz` = `npm pack` 的产物，用 `gh release create v0.1.3 --notes-file docs/release-notes-0.1.3.md dsh-refkeeper-0.1.3.tgz` 传上去；
  **`.zip` 不用管** —— GitHub 每个 release 自动提供 "Source code (zip)"。
- **`package.json` 的 `files` 是显式列表** —— 新增图片必须同时加进 `files` 和 `screenshots.json`，
  否则 npm 包里的 README 会 404，宿主市场也展示不出来。
- **`npm publish` 需要 2FA 的一次性密码**（`--otp=<code>`）。本机账号的 `tfa.mode` 是
  `auth-and-writes`，验证码来自用户的验证器 App；让用户在自己终端跑，别把码带进对话。
- `npm pack` **不是确定性的** —— 同样的内容两次打包 shasum 不同（文件大小逐个一致即可）。
- 发布顺序：**先 commit → 再 pack → 再 push → 最后 release**（未跟踪的新文件不进 tarball）。
- 剩下的可选项：注册表条目在另一个仓库（`awesome-dsh-plugin/awesome-dsh-plugin` 的
  `data/plugins/ymwang92__dsh-refkeeper.yml`），文档说「a resubmission later is fine」。

## 当前维护修复：旧式 arXiv ID 识别（2026-11-09）

- `src/core/identifiers.ts` 仅按 arXiv 历史类别白名单识别旧式 ID，保留类别与子类别，版本号规范化移除；同时支持 abs/pdf URL。
- `src/verify/clients.ts` 的精确 `id_list` 查询与 Atom feed 解析保留旧式完整 ID；无新增依赖。
- `test/identifiers.test.ts` 覆盖 18 个类别根、子类别、裸/前缀 ID、版本、URL、日期/分数反例及 API/feed 往返。
- 验收：`npm run typecheck`、`npx vitest run --maxWorkers=1`（27 files / 370 tests）、`npm run build && node --check lib/client.js`、`jsx-runtime`/`choose` grep（均 0）及 `git diff --check` 通过；`lib/index.js` 为构建产物。

## ⚠️ 先认环境，再认代码：safe-delete 守卫死锁会伪装成「你改坏了」

**2026-11-09 的教训（烧掉 4 小时）**：B2 那批改动本身没问题，是宿主环境的
**safe-delete 守卫死锁**把全量测试变成 **112 个失败**。agent 看到满屏失败，
误以为是自己改坏了，去「修」那些根本没坏的测试，四小时就在这个循环里。

**识别特征（同时出现两条以上就怀疑环境，不要改代码）**：

| 症状 | 说明 |
|---|---|
| shell 输出里反复出现 `Blocked by Security Center rules: delete …` | 守卫把自己的操作也拦了 |
| `[safe-delete][SAFE_DELETE_BULK_GUARD_ERROR] state lock timeout` | 守卫的锁状态坏了 |
| **大量测试同时失败，且失败清单只印标题、没有断言详情** | 清理阶段的异常淹没了断言 |
| 仓库根目录出现 `.probe.txt`、`phupxh62` 这类**随机名**的残留文件 | 删除被拦，临时目录清不掉 |
| 同一个测试文件单独跑能过，全量跑就挂 | 与代码无关，与并发/清理有关 |

**判定方法（一条命令）**：

```sh
node -e "const fs=require('fs'),os=require('os'),p=require('path');
const d=fs.mkdtempSync(p.join(os.tmpdir(),'probe-'));fs.rmSync(d,{recursive:true,force:true});
console.log(fs.existsSync(d)?'守卫在拦删除':'删除正常')"
```

输出「守卫在拦删除」⇒ **是环境问题，不要动代码**。

**处置**：
- 重启 WorkBuddy 会话（守卫在进程内）—— 通常一次就恢复
- 实在不行，在自己的终端里跑 `npx vitest run --maxWorkers=1`（绕开这个 shell）
- 恢复后**重新审视 diff**：昨天那批 482 行改动里有真问题（接线漏了），但那是另一个原因

**下次遇到「测试大面积失败」的第一反应**：先跑上面那条判定命令，别急着改实现。

## 当前阶段：B2 全链路 + 面板改版完成（2026-11-11）

**已交付（全部已提交并推送）**：

| commit | 内容 |
|---|---|
| `706fe06` | B2：PMID / PMCID 识别、PubMed 客户端、核验接线 |
| `59f4322` | 存储层：`StoredReference.identifiers` 加可选 pmid / pmcid；面板字段与草稿 |
| `002f729` | 导出层：BibTeX 并进 note、RIS 加 `AN` 带前缀 |
| `916cedc` | 文案：「捕获文献」/「导出到」/ 存储位置提示 |
| `7d98cfb` | 编辑页独立：自己的头与尾，不再挂捕获与导出区 |
| `cc6afed` | 独立滚动：列表区与表单区各自滚，头尾固定 |
| `de19ea2` | **修**：标识信息组补上 pmid / pmcid（见下） |
| `090d93a` | 刷新中英截图 |

**★ 面板有一条结构性不变量，用测试守着 ★**

`FIELDS` 是全部可编辑字段，`groupDefinitions` 决定每个字段渲染在哪个分组里，
渲染时是 `FIELDS.filter((field) => group.fields.includes(field.key))`。
**⇒ 一个字段不在任何分组里，就永远不会出现在界面上。**

2026-11-10 存储层那轮加了 `pmid` / `pmcid` 的字段与草稿，**却没把它们写进
`groupDefinitions` 的 identifiers 组** ⇒ 存储与导出都对，**但面板上根本没有这两个
输入框**，有 PMID 的记录也看不到、更不能手改。
**没有任何测试发现它 —— 这个面板没有渲染测试，只有真机截图能看出来。**

`test/ui-field-groups.test.ts` 读源码断言「每个 FIELDS 的 key 都出现在某个分组的
fields 里」。**★ 以后往 FIELDS 加字段，必须同时加进分组 ★★**

**验收状态**：

- [x] `npm run typecheck` 通过；`npx vitest run --maxWorkers=1`：30 files / 390 tests 通过。
- [x] `npm run build && node --check lib/client.js` 通过；`jsx-runtime` / `choose` grep 均为 0；`git diff --check` 通过。
- [x] Web 实机截图（中文 + 英文）：提示行出现、列表区独立滚动、编辑页只剩自己的头尾、PMID / PMCID 输入框出现。
- [ ] Electron 桌面定位仍待用户实测。

## ★ 在这台机器上起 DSH web 实例的三条坑 ★

1. **`.credentials.yaml.lock` 删不掉 ⇒ 启动必失败。** 宿主的沙箱对 `unlink` 返回
   EPERM，它自己清不掉自己留下的 lock，下一次启动就撞上。
   **解法：每次启动前 `mv` 掉它**（`rename` 是允许的，`unlink` 不允许）。
   写一个活着的 PID 进去更糟 —— 宿主会以为锁被持有，等到超时。
2. **别复用旧的 `$DSH_HOME`。** 复制一份新的（`cp -R` 不用 unlink）最干净。
3. **安全删除守卫会吞掉 `mkdir` / `rm` 的结果。** `ls file && echo 在 || echo 已删`
   这种写法会误报 —— `ls` 失败就走 `||` 分支。**要判断文件在不在，用 `test -e` 并
   单独看它的退出码，别信 `&&` / `||` 的组合。**

## ★ 改完宿主端代码，必须完全重启 DSH 才生效 ★

宿主进程（Node）启动时就把 `lib/*.js` 读进内存了。`lib/` 是软链到本仓库的
（`~/.dsh/profiles/<profile>/node_modules/dsh-refkeeper`），所以 `git pull` 或
`npm run build` 之后**磁盘上的代码是新的，进程里跑的还是旧的**。

**这个不对称很容易被误判成代码 bug**：

- **客户端 bundle**（`lib/client.js`，面板 UI）每次打开面板都重新加载 ⇒ 面板显示的是新代码；
- **宿主端**（`lib/store-command.js`，`/refs …` 命令）常驻内存 ⇒ 跑的是旧代码。

2026-12-18 的实例：面板里已经出现「引用宏 (LaTeX)」复选框，点导出却报
`unknown option "--format=citation-macro"`。对照报错里的 usage 文本与
`git show b27b0d1:src/host/store-command.ts` 逐字相同，才定位到进程停留在旧提交上。
**判据：把报错里的 usage 文本和某个 commit 的版本对一下，能对上就是没重启。**



**B2 核验与存储层已完成**：标签式 PMID / PMCID 识别、PubMed ESummary / PMCID crosswalk、共享 cache / timeout / retry、可选存储字段与面板编辑/显示均已交付。`SCHEMA_VERSION=1`，`referenceIdentityKey`、`referenceId` 与既有去重行为保持不变；PMID / PMCID 不参与 identity。真实库验收由用户执行。

**本次导出变更**：

| 文件 | 内容 |
|---|---|
| `src/export/bibtex.ts` | PMID / PMCID 追加到既有合并 note；保留 caveats / manual note，不创建第二个 note |
| `src/export/ris.ts` | 增加 `AN  - PMID:` / `AN  - PMC:`，位于既有标识 AN 行之后、URL 之前；其余标签顺序不变 |
| `test/export.test.ts` | 精确断言 BibTeX 单一 note、RIS 行顺序及缺失标识时不生成空行 |

**硬边界**：仅修改 `src/export/bibtex.ts`、`src/export/ris.ts`、`test/export.test.ts` 与本节；`src/export/index.ts`、其他源码、依赖与发布文档未改。无 GUI、联网或 E2E。构建产生的 `lib/index.js` 已恢复，未留在最终改动中。

**验收状态**：

- [x] `npx vitest run --maxWorkers=1 test/export.test.ts`：1 file / 18 tests 通过。
- [x] `npm run typecheck` 通过；`npx vitest run --maxWorkers=1`：28 files / 386 tests 通过。
- [x] `npm run build && node --check lib/client.js` 通过；`jsx-runtime` / `choose` grep 均为 0；`git diff --check` 通过。

**实现判据**：BibTeX PMID / PMCID 与 DOI、abstract、caveats、manual note 合并在一个 note；RIS 以既有字段顺序追加 PMID / PMCID AN，不改原 DOI / ISBN / arXiv / report 行。

### 验收时发现并修掉的漏洞：PubMed URL 构造器不该 throw（2026-11-10）

`src/verify/clients.ts` 的 `pubmedIdUrl` / `pmcSearchUrl` / `pmcSummaryUrl` 一度写成
「标识符格式不对就 throw」。后果实测：

```
verifyCandidate({ pmid: 'PMC7840891' })   → 抛错 PMID must contain 6–8 digits
verifyCandidate({ pmid: 'abc' })           → 抛错
```

用户在面板把 `PMC7840891` 填进 PMID 框 → 存储层宽松存下 → `saveFromPayload` 的
`deps.verify(ref)` 没有 try/catch → **异常一路冒出去，整次保存失败**，
用户看到的是技术错误串而不是「这条核验不了」。

**已修为不 throw**，与既有的 DOI URL 构造器一致（`crossrefDoiUrl` 等只做
`encodeURIComponent`）。改完之后同样输入退化为：

```
verifyCandidate({ pmid: 'PMC7840891' }) → quarantined 0/3 errors=1（进隔离区，不崩）
verifyCandidate({ pmid: '25882522' })   → verified 3/3
```

`test/verify-pubmed.test.ts` 里三条 `expect(...).toThrow(...)` 同步改成了
「构造出 URL 且不抛错」的断言。

### 核验层的两条约定

### ★ `lib/` 是 git 跟踪的构建产物，改了 `src/` 必须重新 build 并提交 `lib/` ★

`lib/index.js`（宿主入口）、`lib/client.js`（客户端入口）及 `tsdown` 输出的
同目录共享 chunks 都在版本控制里，`npm run build` 会重新生成它们。**插件和 npm 包
包含整个 `lib/` 目录** —— 源码改了而构建产物没跟上，用户拿到的就是旧功能。

2026-11-10 导出层那批改动就踩了这个：源码改对了、测试也过了，
但 `lib/index.js` 被还原成了改动前的版本，导出层的功能没有进到发布产物里。

**判断方法**：

```sh
grep -rcE 'PMID: |PMC: ' lib/    # 逐文件统计全部构建产物，不假定代码仍在 lib/index.js
```

**每次改完 `src/` 都要**：`npm run build` → 确认 `git status` 里 `lib/` 是 M →
提交时把它一起 `git add`。

### 当前阶段：tsdown 分块构建产物（2026-11-15）

- `tsdown` 可能把共享实现拆到 `lib/judge-<hash>.js` 等带 hash 的同目录 chunk；hash 名会随内容变化。构建产物门禁应扫描整个 `lib/`，不要固定检查 `lib/index.js` 或某个 chunk 名。
- `lib/index.js` 通过相对路径导入同目录 chunk；`package.json` 的 `type` 为 `module`，宿主必须以 ESM 方式加载入口及其 chunk。
- `7502de5` 的提交说明把 `choose` 数量写错：按门禁使用的区分大小写 `grep -c 'choose'`，`lib/index.js` 在提取前后均为 15；实际门禁检查 `lib/client.js`，结果为 0。`--choose` 与 `--choose-dir` 是合法的宿主命令参数，不构成门禁例外。

**① URL 构造器永远不 throw。** 标识符解析不了就是**查不到**（服务器返 404，fetch 层接住），
不是抛错。新增 registry 时照 `crossrefDoiUrl` 的样子写。

**② 存储层解析宽松，UI 层可以严格。** `identifiers()` 对 pmid 只去空白、pmcid 去空白加大写，
不校验位数 —— 存储层不该因为格式怪就丢数据。现有 DOI / arXiv ID / URL 输入框也都没有
格式校验，坏格式只会让核验查不到、进隔离区，不会污染主库。

**★ 面板副行不显示 PMID 是设计选择 ★** —— 副行是给人看的摘要（作者 · 年份 · 出版物 · 原因），
PMID 出现在详情页的「标识信息」组里。

## 历史阶段：B3 已过 → 修 P1–P4 → M2 终验（均已完成）

| 批次 | 内容 | 授权边界 |
|---|---|---|
| M1 | 修 `refs/` 落盘失败（宿主沙箱下 rename/unlink 不可用） | 已收口。**唯一破例触碰 `src/store/` 的批次** |
| B3 | 详情视图独立化 + 三组分组 + 类型下拉 | 已收口。只动 `src/client.tsx`、`src/ui/` |
| **P1–P4** | B3 验收暴露的四个缺陷（见下） | 只动 `src/client.tsx`、`src/ui/`（可新增模块）、`test/` |
| M2 | V1–V12 终验，含 V9/V10/V11 | **不改产品代码**，只产出验收记录与截图 |

**M2 的判定纪律**：没验到的断言写「**未测**」，不许写成「通过」。

### 当前待修（P1–P4，全部在客户端边界内）

| # | 缺陷 | 修法要点 |
|---|---|---|
| **P1** | `status:'saved'` 的条目仍带 `reason:'quarantined'`（实测 `last-capture.json.v2`）→ 徽章「已入表」与副行「· quarantined」自相矛盾 | `entry.status === 'saved'` 时不渲染 reason。**不要改宿主侧 batch 写入** |
| **P2** | `parseManualSaveResult` 只匹配 `saved\|updated`，但宿主 `store-command.ts:1357` 输出 `edited <id> → refs/…`；且只匹配 `refs.json` 不匹配 `quarantine.json` → **「保存修改」的结果解析不出来** | 正则补 `edited` 与 quarantine 路径 |
| **P3** | `commandSnapshotOf` 每次调用都全量遍历事件流 + `JSON.stringify`，`useSyncExternalStore` 每次通知都调 → **O(N²)** | ref 缓存：仅当 `revision`/`size` 变化时重算 |
| **P4** | 客户端逻辑**零测试覆盖**（354 个测试全在 core/store/host 层）→ P1/P2 正是这个缺口漏掉的 | 把纯逻辑抽到可测模块并补单测 |

### 待验收（M2）

**V1–V8、V12 已在 B3 build 上实测通过**（见下表）。**V9 / V10 / V11 尚未测**：
命令字面量、多作者解析、手动入表走 `/refs save`。

### M1 存储降级（已实施）

`writeFileAtomic` 对所有目标先走标准原子写（tmp + rename）；仅 rename 失败时才降级到不可变版本快照 + SHA-256 校验日志。首次 rename 失败后，解析后的绝对路径会在进程内记入 sticky fallback 集，同一进程后续写该路径直接走快照；进程重启后缓存清空，每个路径重新尝试一次原子写。

快照/日志内部机制与读取顺序保持不变。快照文件仍不清理；写入不会 fsync，因此不提供断电持久性保证。回归覆盖 rename 失败后的快照回退、同路径 sticky 行为，以及 rename 成功时不创建快照。

## GUI 实证（2026-11-08 实测跑通的版本）

```bash
CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
REPO="/Users/ymwang/Documents/deepseek-harness/default-workspace/dsh-refkeeper"
VH="$REPO/.dsh-verify"          # 隔离 HOME 必须在仓库内，见「已知宿主侧问题」第 4 条
EDGE="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"

# 1) 隔离 HOME + 凭据（缺 DeepSeek 凭据就没有模型 → 输入框禁用 → 面板不出现）
mkdir -p "$VH/.dsh"
cp ~/.dsh/.credentials.yaml "$VH/.dsh/.credentials.yaml" && chmod 600 "$VH/.dsh/.credentials.yaml"

# 2) profile 必须从出厂 web 模板派生，否则缺 @deepseek-ai/dsh-web-app，不会起 HTTP 服务
DSH_HOME="$VH/.dsh" "$CLI" refkeeper-web --from-default-profile web
DSH_HOME="$VH/.dsh" "$CLI" plugin --profile refkeeper-web add "$REPO"

# 3) 启动前用【独立一条命令】删残留锁 —— 复合命令里的 rm 会被沙箱拦
rm -f "$VH/.dsh/.credentials.yaml.lock"

# 4) 起 web（--no-open 免得弹浏览器；日志里拿 token）
cd "$REPO" && DSH_HOME="$VH/.dsh" "$CLI" --profile refkeeper-web --port 3099 --no-open
#   → dsh web: http://127.0.0.1:3099/?token=XXXX

# 5) 起 headless Edge —— --no-sandbox 必须加，否则 Chromium 自己的沙箱起不来：
#    SIGTRAP: sandbox initialization failed: Operation not permitted
pkill -f "remote-debugging-port=9333"; rm -rf /tmp/dsh-edge
"$EDGE" --headless=new --no-sandbox --disable-gpu --remote-debugging-port=9333 \
  --user-data-dir=/tmp/dsh-edge --no-first-run --no-default-browser-check \
  "http://127.0.0.1:3099/?token=XXXX" &

# 6) 驱动
node dev/gui-probe.mjs 9333 .e2e-panel.png     # 截图
node dev/gui-eval.mjs 9333 "$(cat /tmp/expr.js)"   # 读 DOM（表达式放文件，避免 shell 吃掉引号）
```

### 四个必须手动做的前置动作

| 动作 | 为什么 |
|---|---|
| **删掉 `$DSH_HOME/.credentials.yaml.lock`**（独立一条命令） | 锁残留 → `connection` 插件 `unlink` 撞 EPERM → 启动失败，连带 7 个插件不激活 |
| **选一个模型**（`DeepSeek-V4.1-Flash` / `DeepSeek-V4-Pro`） | 没选 → 发送按钮禁用 → 面板不出现。日志里出现 `model listing ... loaded 2 model(s)` 即凭据已生效 |
| **先发一条消息建会话** | `conversation.composer.dock` 插槽**只在真实会话里挂载**；欢迎页 hero 上只有 `conversation.input.left`，所以按钮在、面板不在。点一下捕获按钮也会触发挂载 |
| **从斜杠命令补全菜单里选中 `refs`** | 面板的 `inputActions.setDraft` + `submit()` 在 web composer 里**不生效**（命令根本没进会话）；手动输入 `/refs` 会弹出「指令 → refs」菜单，选中后再补参数回车即可执行 |

### B3 build 实测结果（2026-11-08，宿主 GUI）

> P1–P4 修复后的 build 于 2026-11-08 16:20–17:00 复验，下表为**当前有效**的结果。
> 批次含 3 条：`10.1126/science.1259855`（saved/verified，19 位作者）、`10.18653/v1/N19-1423`
> （saved/verified，4 位作者）、`10.48550/arXiv.1706.03762`（quarantined）。

| # | 断言 | 实测 | |
|---|---|---|---|
| V1 | 面板宽度 | `420` | ✅ |
| V2 | `details`/`summary` 元素数 | `0` | ✅ |
| V3 | 徽章 | 「已入表」`rgb(34,197,94)`；「⚠ 隔离」`rgb(245,158,11)`；底色均为 14% color-mix | ✅ |
| V4 | 标题截断 | `text-overflow: ellipsis` + `nowrap` | ✅ |
| V5 | 详情类型下拉 | `<select>`，`journalArticle`，7 个选项 = `REF_TYPES` | ✅ |
| V6 | 详情三组分组 | 标识信息 / 书目信息 / 出版信息 | ✅ |
| V7 | 副行 | saved 条目：`Steffen, Will et al. · 2015 · Science`（**无 reason**，P1 生效）；quarantined 条目：`Vaswani, A. et al. · 2017 · 48550/arXiv · quarantined`（**有 reason**） | ✅ |
| V9 | 命令字面量 | `/refs capture --scope=all`（client.tsx:883-885）、`/refs save --payload=<base64url>`（:862）、`/refs export …`（:898）—— **一字未改**（静态验证） | ✅ |
| V10 | 多作者解析 | `Steffen, Will et al.`（19 位）、`Devlin, J. et al.`（4 位）、`Vaswani, A. et al.`（3 位）—— 均正确折叠为「第一作者 et al.」 | ✅ |
| V12 | 面板内「选择文件夹」字样 | 无 | ✅ |
| V11 | 手动入表走 `/refs save` | skipped 条目（`title` 空 + 查不到的 DOI）→ 面板出「手动入表」→ 独立创建视图（14 字段三组）→ 填表后「保存并入表」未禁用 → 宿主回 `already in the library doi:10.48550/arxiv.1706.03762;` → 面板显示「该文献已在文献库中。」 | ✅ |

**★ 制造 skipped 条目的正确写法（供以后复现）★**
`extractCandidates` 对带 `doi:` / `arXiv:` 前缀的文本会把前缀当标题
（`doi:10` / `arXiv:2601` / `https://doi`），那样的条目会走 **quarantined** 而不是 skipped。
**要 skipped 必须让标题真的为空**：去掉前缀即可 ——

```
Foo, B., and Bar, C. (2020). 10.9999/this-doi-does-not-exist-xyz123
  → title="" | doi="10.9999/this-doi-does-not-exist-xyz123" | year=undefined | authors=[]
```

核验查不到这个 DOI → 标题仍空 → `capture-save.ts:119` 判 `skipped` ✓
（另注：裸 DOI 会被当成「存在性检查」，核验会用 registry 记录补全字段 —— 所以
`doi:10.1126/science.1259855` 那样只写标识符也能入表，不会 skipped。）

### 面板定位偏差（Portal 修复已实现；桌面 GUI 验收待用户）

根因：祖先链上的 `transform` 等属性会改变 `position: fixed` 的包含块。用户在 748×425 的注入实测中，L5/L8 使探针由 `(304,84)` 偏到 `(297,198)`；portal 到 `body` 后保持 `(304,84)`。
修复：`CapturePanel` 将原面板 section 渲染到 `document.body`；宿主 slot、420px 样式与交互未改。
状态：静态门禁通过，Client Slot 仍 active；实际 Web DOM/交互未测，Electron 桌面位置待用户验收。完整测量与验证记录见 [`docs/verification-log.md`](docs/verification-log.md)。


### 截图现状

`docs/images/panel.png` 与 `docs/images/composer.png` 已按当前 build 重截（2026-11-08）。
**`panel-en.png` 与 `composer-en.png` 仍是旧图** —— 英文版需要把宿主 locale 切成英文后重截
（`src/ui/strings.ts` 的 `stringsFor(tag)` 由宿主 `ctx.get('locale')` 决定，宿主默认跟随系统中文；
本机 web UI 里没找到语言切换入口）。


### 已知宿主侧问题（不是本项目引入）

1. **本机 DSH 沙箱后端不可用** —— DSH 报
   `sandbox mode "workspace-write" is requested but no sandbox backend is usable on this host …
   Runner failure: sandbox-exec: sandbox_apply: Operation not permitted`。
   macOS 的 `sandbox-exec` 在这台机器上起不来。**这一条解释了本项目历史上所有怪象**：
   `rename`/`unlink` 返回 EPERM、`connection` 插件启动失败、模型的 bash 工具全挂。
   **⇒ 本机只能验 slash command 路径**（插件自己执行，不经模型工具）；
   全链路验证需要把 DSH 的「文件权限」切到 `danger-full-access`（UI 级设置，profile patch 里没有）——
   **那是宿主环境问题，不要为了它改产品代码，也不要擅自改用户的权限设置。**
2. **`refs/` 落盘**：宿主沙箱允许创建/覆盖/追加写，但 `rename` 与 `unlink` 返回 `EPERM`。
   M1 已用「不可变版本快照 + SHA-256 校验日志」绕开，细节见 [`docs/store-fallback.md`](docs/store-fallback.md)。
3. **DOI 抽取被回复文本污染**：模型回复里的 `[10 54–58 (2013) · 1038/nature12373](https://doi…)`
   会让抽取器读出错误 DOI。要测出「已入表」条目，消息里得写成**带标题的完整引用**，别用裸 DOI。
   `10.1029/2005WR006155` 是**死 DOI**，别拿它当测试样本。
4. **隔离 HOME 必须在仓库内**（`dsh-refkeeper/.dsh-verify/.dsh`，已 gitignore）：
   放在 `default-workspace/` 或 `$HOME/` 下时，`connection` 插件仍会撞 unlink EPERM。
   真实 `~/.dsh/` 里没有残留锁，所以桌面应用一直正常。

## 易踩的坑

实施稿 §7 列了 7 条，其中最容易出错的两条：

- `parseAuthors` 的分隔符**不含换行**，必须**逐行**调用后展平（实施稿 §3.5）。
- batch 是**持久化快照**，手动入表后列表不会自动刷新，要客户端就地更新行状态（实施稿 §3.4）。

## 其他

- 历史验收记录（含 M1 各轮结论与 P1–P4 的完整证据）：[`docs/verification-log.md`](docs/verification-log.md)。
- 发布前必看 `docs/m4-gui-slot-verification.md`：里面有隔离 profile + CDP 驱动 GUI 实证的原始流程。
- 改动用户可见界面时，`docs/images/panel.png` 与 `panel-en.png` 需要重新截图（README 两处都在引用）。
