# Citation-order examples

The `en/` and `zh/` directories contain the same manually curated references and translated manuscript text. Each `outputs/` folder contains GB/T 7714, APA 7, IEEE, LaTeX macro, Word macro, BibTeX, RIS, and Zotero CSL-JSON examples. The structured BibTeX, RIS, and Zotero CSL outputs are expected to be byte-identical whether or not manuscript text is supplied.

Regenerate every output from the repository root with Node.js:

```sh
node --experimental-strip-types docs/examples/generate.mjs
```

The fixtures are examples, not live-verified library records. The generator imports the actual `renderExport` implementation and checks the structural-export invariant; it does not query registries or modify a user's library.

For a real isolated stdio MCP flow with live registry verification, see [the demo](../demo.md). The project direction is in the [roadmap](../../ROADMAP.md).
