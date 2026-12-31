# Roadmap

This is a public direction-of-travel summary, not a release schedule.

| # | Area | Status | Current scope |
|---|---|---|---|
| ① | Zotero interoperability | Complete | Import/export formats, CSL records, and generated citekey compatibility. |
| ② | Citation integrity | Complete | Registry-backed identity checks and readable verification results for captured references. |
| ③ | Manuscript exports | Complete | GB/T 7714, APA 7, IEEE, LaTeX/Word citation macros, and ordering by identifier, citekey, or author-year text. |
| ④ | Operationalization | Complete | Bilingual examples and live MCP demo, issue templates, registry metadata, and refreshed panel/detail/composer screenshots. |
| ⑤ | Reliability hardening | Complete | Workspace-isolated persistent registry caching with TTL, bounded capture lookups, in-flight URL deduplication, and regression coverage. |
| ⑥ | Chinese research workflows | Partial | Offline CNKI/Wanfang and EndNote/RefWorks field-text import, GB/T variants, and explicit v1 title/author/container aliases; live CNKI/Wanfang metadata lookup and automatic translation remain open. |
| ⑦ | Team collaboration | Not started | Shared-library workflows, review/CI citation checks, and conflict-aware collaboration. |
| ⑧ | Hosted access | Not started | Authentication and a secure public HTTPS service. |

Before 1.0, reliability work should explicitly address fsync durability, multi-file transactions, and retention/cleanup policy for immutable storage snapshots. These are not current guarantees.
