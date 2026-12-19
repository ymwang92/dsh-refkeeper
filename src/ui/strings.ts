export interface Strings {
  readonly button: string
  readonly buttonTitle: string
  readonly heading: string
  readonly scopeLabel: string
  readonly scopeTurn: string
  readonly scopeLastN: string
  readonly scopeAll: string
  readonly turnsLabel: string
  readonly exportSelection: string
  readonly capture: string
  readonly export: string
  readonly exportAll: string
  readonly audit: string
  readonly auditLoading: string
  readonly auditReport: string
  readonly auditScope: string
  readonly auditScrollHint: string
  readonly auditClose: string
  readonly auditError: string
  readonly defaultDirLabel: string
  readonly storedNotice: string
  readonly defaultDirUnset: string
  readonly dirPlaceholder: string
  readonly dirSave: string
  readonly dirClearLabel: string
  readonly formatLabel: string
  readonly formatBibtex: string
  readonly formatRis: string
  readonly formatCslJson: string
  readonly formatZoteroCsl: string
  readonly formatBbtBibtex: string
  readonly formatGbt7714: string
  readonly formatApa: string
  readonly formatIeee: string
  readonly formatCitationMacro: string
  readonly formatCitationMacroWord: string
  /**
   * The panel has no manuscript-body box, so these three are unused for now.
   * They stay because `--cite-text` still works on the command line and
   * through the MCP tool, and a future source of body text would want them.
   */
  readonly citationOrderLabel: string
  readonly citationOrderHint: string
  readonly citationOrderPlaceholder: string
  readonly captureTruncated: string
  readonly batchHeading: string
  readonly batchEmpty: string
  readonly refresh: string
  readonly selectedCount: string
  readonly authorConjunction: string
  readonly manualOpen: string
  readonly manualSave: string
  readonly fieldFirstAuthor: string
  /** Tooltip on the mark that says the model annotated this entry. */
  readonly annotated: string
  /** Move a quarantined entry into the library after a fresh check. */
  readonly promoteVerify: string
  /** Move a quarantined entry in as manually accepted, no registry check. */
  readonly promoteManual: string
  readonly statusSaved: string
  readonly statusQuarantined: string
  readonly statusSkipped: string
  readonly statusFailed: string
  readonly close: string
  readonly unavailable: string
  readonly detailsSave: string
  readonly detailsSaved: string
  readonly detailsStale: string
  readonly detailsReset: string
  readonly manualSavePending: string
  readonly manualSaveConfirmed: string
  readonly manualSaveNextCapture: string
  readonly manualSaveAlready: string
  readonly manualSaveQuarantined: string
  readonly manualSaveUnconfirmed: string
  readonly detailsSubmitted: string
  readonly manualSaveValidation: string
  readonly groupIdentifiers: string
  readonly groupBibliography: string
  readonly groupPublication: string
  readonly quarantineNotice: string
  readonly latestVerificationReasons: string
  readonly detailBack: string
  readonly detailCreate: string
  readonly detailEdit: string
  readonly fieldType: string
  readonly fieldTitle: string
  readonly fieldAuthors: string
  readonly fieldAuthorsHint: string
  readonly fieldContainer: string
  readonly fieldYear: string
  readonly fieldVolume: string
  readonly fieldIssue: string
  readonly fieldPages: string
  readonly fieldPublisher: string
  readonly fieldPlace: string
  readonly fieldLanguage: string
  readonly fieldDoi: string
  readonly fieldArxiv: string
  readonly fieldPmid: string
  readonly fieldPmcid: string
  readonly fieldIsbn: string
  readonly fieldReportNumber: string
  readonly fieldLccn: string
  readonly fieldOclc: string
  readonly fieldOpenlibraryId: string
  readonly fieldUrl: string
  readonly registrySettingsHeading: string
  /** Label of the same button while the registry settings are open. */
  readonly registrySettingsBack: string
  readonly registrySettingsHint: string
  readonly registryPrivateMode: string
  readonly registryPrivateModeHelp: string
  readonly registryMailto: string
  readonly registryCrossref: string
  readonly registryDatacite: string
  readonly registryOpenalex: string
  readonly registryArxiv: string
  readonly registryPubmed: string
  readonly registryOpenlibrary: string
  readonly registryDefaultStatus: string
  readonly registryCustomStatus: string
  readonly registrySettingsReload: string
  readonly registrySettingsSave: string
  readonly registrySettingsLoading: string
  readonly registrySettingsSaved: string
  readonly registrySettingsWarnings: string
  readonly registrySettingsUnavailable: string
}

export const EN: Strings = {
  button: 'Refs',
  buttonTitle: 'Capture references from this conversation',
  heading: 'Capture references',
  scopeLabel: 'Scope',
  scopeTurn: 'This turn',
  scopeLastN: 'Last N turns',
  scopeAll: 'Whole conversation',
  turnsLabel: 'Turns',
  exportSelection: 'Tick the references to export.',
  capture: 'Capture references',
  export: 'Export this capture',
  exportAll: 'Export all references',
  audit: 'Audit references',
  auditLoading: 'Running audit…',
  auditReport: 'Reference audit report',
  auditScope: 'This report checks your entire reference library, including saved and quarantined items—not just this capture.',
  auditScrollHint: 'Scroll the report below to review all details and entries.',
  auditClose: 'Close report',
  auditError: 'Could not start the audit command. Reopen the panel and retry.',
  defaultDirLabel: 'Export to',
  storedNotice: '{n} saved to refs/refs.json in this workspace',
  defaultDirUnset: 'not set (refs/exports/)',
  dirPlaceholder: 'Paste a folder path…',
  dirSave: 'Save folder',
  dirClearLabel: 'Clear',
  formatLabel: 'Formats',
  formatBibtex: 'BibTeX',
  formatRis: 'RIS',
  formatCslJson: 'CSL-JSON',
  formatZoteroCsl: 'Zotero CSL-JSON',
  formatBbtBibtex: 'Better BibTeX',
  formatGbt7714: 'GB/T 7714',
  formatApa: 'APA 7',
  formatIeee: 'IEEE',
  formatCitationMacro: 'Citation macro (LaTeX)',
  formatCitationMacroWord: 'Citation macro (Word)',
  citationOrderLabel: 'Number by citation order',
  citationOrderHint: 'Paste the manuscript body. Identifiers in it (DOI, PMID, arXiv:, ISBN, …) decide the order of the reference list and the macros; plain citation markers such as [1] or (Smith, 2020) reorder nothing.',
  citationOrderPlaceholder: 'Paste the manuscript body here…',
  captureTruncated: 'Scan budget reached: the newest complete messages total {chars} characters; older content was omitted.',
  batchHeading: 'Last capture',
  batchEmpty: 'Nothing captured yet — the export buttons then fall back to the whole library.',
  refresh: 'Refresh list',
  selectedCount: '{n} selected for export',
  authorConjunction: 'and',
  manualOpen: 'Enter manually',
  manualSave: 'Save manually',
  fieldFirstAuthor: 'First author',
  annotated: 'annotated',
  promoteVerify: 'Re-verify',
  promoteManual: 'Store as manual',
  statusSaved: 'saved',
  statusQuarantined: '⚠ quarantined',
  statusSkipped: 'skipped',
  statusFailed: 'failed',
  close: 'Close',
  unavailable: 'The composer is not ready yet; reopen the panel and retry.',
  detailsSave: 'Save changes',
  detailsSaved: 'Saved. Exports now use these fields.',
  detailsStale:
    'This entry was captured before field snapshots existed, so only its title, year and id are known. Capture again to pull the full record from the registries.',
  detailsReset: 'Revert',
  manualSavePending: 'Saving reference…',
  manualSaveConfirmed: 'Reference saved to your library.',
  manualSaveNextCapture: 'This update will be included in the next capture.',
  manualSaveAlready: 'This reference is already in your library.',
  manualSaveQuarantined: 'Reference saved to quarantine for review.',
  manualSaveUnconfirmed: 'Save result could not be confirmed. Check the command output.',
  detailsSubmitted: 'Edit command submitted.',
  manualSaveValidation: 'Enter a title, at least one author, and a valid year.',
  groupIdentifiers: 'Identifiers',
  groupBibliography: 'Bibliographic details',
  groupPublication: 'Publication',
  quarantineNotice: 'This reference is quarantined and may be excluded from standard exports until verified.',
  latestVerificationReasons: 'Latest verification reasons:',
  detailBack: 'Back to list',
  detailCreate: 'Complete reference',
  detailEdit: 'Edit reference',
  fieldType: 'Type',
  fieldTitle: 'Title',
  fieldAuthors: 'Authors (one per line)',
  fieldAuthorsHint: 'Family, Given',
  fieldContainer: 'Publication',
  fieldYear: 'Year',
  fieldVolume: 'Volume',
  fieldIssue: 'Issue',
  fieldPages: 'Pages',
  fieldPublisher: 'Publisher',
  fieldPlace: 'Place',
  fieldLanguage: 'Language',
  fieldDoi: 'DOI',
  fieldArxiv: 'arXiv ID',
  fieldPmid: 'PMID',
  fieldPmcid: 'PMCID',
  fieldIsbn: 'ISBN',
  fieldReportNumber: 'Report number',
  fieldLccn: 'LCCN',
  fieldOclc: 'OCLC',
  fieldOpenlibraryId: 'Open Library ID',
  fieldUrl: 'URL',
  registrySettingsHeading: 'Registry settings',
  registrySettingsBack: 'Back',
  registrySettingsHint: 'Base URLs only; registry paths are appended automatically. Leave defaults unchanged to use public endpoints.',
  registryPrivateMode: 'Private mode (no registry requests)',
  registryPrivateModeHelp: 'When enabled, captures are stored as manual and explicitly not verified; no registry requests are sent.',
  registryMailto: 'Contact email (mailto)',
  registryCrossref: 'Crossref base URL',
  registryDatacite: 'DataCite base URL',
  registryOpenalex: 'OpenAlex base URL',
  registryArxiv: 'arXiv base URL',
  registryPubmed: 'PubMed E-utilities base URL',
  registryOpenlibrary: 'Open Library base URL',
  registryDefaultStatus: 'Default',
  registryCustomStatus: 'Custom',
  registrySettingsReload: 'Reload settings',
  registrySettingsSave: 'Save settings',
  registrySettingsLoading: 'Loading registry settings…',
  registrySettingsSaved: 'Registry settings saved.',
  registrySettingsWarnings: 'Invalid endpoint URL(s) were ignored; defaults are active for those registries.',
  registrySettingsUnavailable: 'The composer is not ready; reopen the panel to manage registry settings.',
}

export const ZH: Strings = {
  button: '引用',
  buttonTitle: '从当前对话中捕获文献',
  heading: '捕获文献',
  scopeLabel: '范围',
  scopeTurn: '本轮',
  scopeLastN: '前 N 轮',
  scopeAll: '全部对话',
  turnsLabel: '轮数',
  exportSelection: '勾选需要导出的文献',
  capture: '捕获文献',
  export: '导出本次捕获',
  exportAll: '导出全部文献',
  audit: '检查文献',
  auditLoading: '正在检查…',
  auditReport: '文献检查报告',
  auditScope: '本报告检查整个文献库，包括已保存和隔离的条目，不只检查本次捕获。',
  auditScrollHint: '可在下方滚动查看完整报告和全部条目。',
  auditClose: '关闭报告',
  auditError: '无法启动检查命令，请重新打开面板再试。',
  defaultDirLabel: '导出到',
  storedNotice: '{n} 条已存入工作区的 refs/refs.json',
  defaultDirUnset: '未设置（refs/exports/）',
  dirPlaceholder: '粘贴文件夹路径…',
  dirSave: '保存文件夹',
  dirClearLabel: '清除',
  formatLabel: '导出格式',
  formatBibtex: 'BibTeX',
  formatRis: 'RIS',
  formatCslJson: 'CSL-JSON',
  formatZoteroCsl: 'Zotero CSL-JSON',
  formatBbtBibtex: 'Better BibTeX 格式',
  formatGbt7714: 'GB/T 7714',
  formatApa: 'APA 7',
  formatIeee: 'IEEE',
  formatCitationMacro: '引用宏 (LaTeX)',
  formatCitationMacroWord: '引用宏 (Word)',
  citationOrderLabel: '按引用顺序编号',
  citationOrderHint: '粘贴正文。正文里的标识符（DOI、PMID、arXiv:、ISBN 等）决定参考文献表与引用宏的编号顺序；只有 [1]、(Smith, 2020) 这类引用标记不会重排。',
  citationOrderPlaceholder: '在这里粘贴正文…',
  captureTruncated: '已达到扫描上限：保留的最新完整消息合计 {chars} 个字符；更早内容未纳入。',
  batchHeading: '最近一次捕获',
  batchEmpty: '还没有捕获记录；此时导出会退回整库。',
  refresh: '刷新列表',
  selectedCount: '已选择 {n} 条待导出',
  authorConjunction: '和',
  manualOpen: '手动入表',
  manualSave: '保存并入表',
  fieldFirstAuthor: '首作者',
  annotated: '已注解',
  promoteVerify: '重新核验',
  promoteManual: '人工确认入表',
  statusSaved: '已入表',
  statusQuarantined: '⚠ 隔离',
  statusSkipped: '跳过',
  statusFailed: '失败',
  close: '关闭',
  unavailable: '输入框尚未就绪，请重新打开面板再试。',
  detailsSave: '保存修改',
  detailsSaved: '已保存，导出将使用修改后的字段。',
  detailsStale:
    '这条是较早捕获留下的，只存了标题、年份和标识，没有完整字段。重新捕获一次即可从 Crossref / OpenAlex 补全。',
  detailsReset: '还原',
  manualSavePending: '正在保存条目…',
  manualSaveConfirmed: '条目已保存到文献库。',
  manualSaveNextCapture: '此更新将在下次捕获时持久化。',
  manualSaveAlready: '该文献已在文献库中。',
  manualSaveQuarantined: '条目已保存到隔离区，等待复核。',
  manualSaveUnconfirmed: '无法确认保存结果，请检查命令输出。',
  detailsSubmitted: '编辑命令已提交。',
  manualSaveValidation: '请填写标题、至少一位作者和有效年份。',
  groupIdentifiers: '标识信息',
  groupBibliography: '书目信息',
  groupPublication: '出版信息',
  quarantineNotice: '该条目处于隔离状态；核验前可能不会包含在常规导出中。',
  latestVerificationReasons: '最近一次核验原因：',
  detailBack: '返回列表',
  detailCreate: '补全文献信息',
  detailEdit: '编辑文献',
  fieldType: '条目类型',
  fieldTitle: '标题',
  fieldAuthors: '作者（每行一个）',
  fieldAuthorsHint: '“姓, 名”',
  fieldContainer: '出版物',
  fieldYear: '年份',
  fieldVolume: '卷',
  fieldIssue: '期',
  fieldPages: '页码',
  fieldPublisher: '出版社',
  fieldPlace: '出版地',
  fieldLanguage: '语言',
  fieldDoi: 'DOI',
  fieldArxiv: 'arXiv ID',
  fieldPmid: 'PMID',
  fieldPmcid: 'PMCID',
  fieldIsbn: 'ISBN',
  fieldReportNumber: '报告号',
  fieldLccn: 'LCCN',
  fieldOclc: 'OCLC',
  fieldOpenlibraryId: 'Open Library ID',
  fieldUrl: 'URL',
  registrySettingsHeading: '注册源设置',
  registrySettingsBack: '返回',
  registrySettingsHint: '仅填写基础 URL；系统会自动追加注册源路径。保留默认地址即可使用公共端点。',
  registryPrivateMode: '隐私模式（不发送注册源请求）',
  registryPrivateModeHelp: '启用后，捕获条目会标记为人工且明确显示未核验；不会发送任何注册源请求。',
  registryMailto: '联系邮箱（mailto）',
  registryCrossref: 'Crossref 基础 URL',
  registryDatacite: 'DataCite 基础 URL',
  registryOpenalex: 'OpenAlex 基础 URL',
  registryArxiv: 'arXiv 基础 URL',
  registryPubmed: 'PubMed E-utilities 基础 URL',
  registryOpenlibrary: 'Open Library 基础 URL',
  registryDefaultStatus: '默认',
  registryCustomStatus: '自定义',
  registrySettingsReload: '重新读取设置',
  registrySettingsSave: '保存设置',
  registrySettingsLoading: '正在读取注册源设置…',
  registrySettingsSaved: '注册源设置已保存。',
  registrySettingsWarnings: '无效的端点 URL 已忽略；相应注册源使用默认地址。',
  registrySettingsUnavailable: '输入框尚未就绪，请重新打开面板管理注册源设置。',
}

/** Pick a dictionary for one BCP 47 tag, defaulting to English. */
export function stringsFor(tag: string | undefined): Strings {
  return tag !== undefined && tag.toLowerCase().startsWith('zh') ? ZH : EN
}
