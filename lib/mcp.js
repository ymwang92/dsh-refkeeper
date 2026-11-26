#!/usr/bin/env node
import { H as extractCandidates, O as renderExport, n as verifyCandidate } from "./lookup-p34EHI6A.js";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
// package.json
var version = "0.1.8";
// src/mcp/server.ts
const refTypeSchema = z.enum([
	"journalArticle",
	"conferencePaper",
	"preprint",
	"report",
	"thesis",
	"book",
	"webpage"
]);
const authorSchema = z.object({
	family: z.string().optional(),
	given: z.string().optional(),
	literal: z.string().optional(),
	sequence: z.number().int().optional()
}).strict();
const identifiersSchema = z.object({
	doi: z.string().optional(),
	arxiv: z.string().optional(),
	pmid: z.string().optional(),
	pmcid: z.string().optional(),
	isbn: z.string().optional(),
	lccn: z.string().optional(),
	oclc: z.string().optional(),
	openlibraryId: z.string().optional(),
	reportNumber: z.string().optional()
}).strict();
const provenanceSchema = z.object({
	sessionId: z.string().optional(),
	seqStart: z.number().int().optional(),
	seqEnd: z.number().int().optional(),
	scope: z.string().optional(),
	trigger: z.enum([
		"button",
		"command",
		"tool"
	]).optional(),
	capturedAt: z.string()
}).strict();
const verificationSchema = z.object({
	status: z.enum([
		"verified",
		"warning",
		"unverified",
		"quarantined",
		"manual"
	]),
	checkedAt: z.string().optional(),
	passed: z.number().int().optional(),
	checks: z.object({
		title: z.number().optional(),
		yearDelta: z.number().optional(),
		firstAuthor: z.boolean().optional()
	}).strict().optional(),
	sources: z.array(z.string()).optional(),
	reasons: z.array(z.string()).optional(),
	note: z.string().optional()
}).strict();
const annotationSchema = z.object({
	summary: z.string().optional(),
	relevance: z.string().optional(),
	evidence: z.string().optional(),
	caveats: z.string().optional(),
	source: z.enum([
		"model",
		"user",
		"hybrid"
	]).optional(),
	status: z.enum(["complete", "pending"]).optional(),
	updatedAt: z.string().optional()
}).strict();
const storedReferenceSchema = z.object({
	id: z.string(),
	type: refTypeSchema,
	language: z.string().optional(),
	title: z.string(),
	containerTitle: z.string().optional(),
	authors: z.array(authorSchema),
	year: z.number().int().optional(),
	volume: z.string().optional(),
	issue: z.string().optional(),
	pages: z.string().optional(),
	publisher: z.string().optional(),
	publisherPlace: z.string().optional(),
	identifiers: identifiersSchema,
	url: z.string().optional(),
	accessed: z.string().optional(),
	provenance: provenanceSchema,
	verification: verificationSchema,
	annotation: annotationSchema.optional(),
	tags: z.array(z.string()).optional(),
	bibtexKey: z.string().optional(),
	addedAt: z.string(),
	updatedAt: z.string()
}).strict();
const verifyInputSchema = z.object({
	title: z.string().optional(),
	authors: z.array(z.string()).optional(),
	year: z.number().int().optional(),
	doi: z.string().optional(),
	arxivId: z.string().optional(),
	pmid: z.string().optional(),
	pmcid: z.string().optional(),
	reportNumber: z.string().optional(),
	isbn: z.string().optional(),
	url: z.string().optional(),
	privateMode: z.boolean().optional()
}).strict();
function textResult(value) {
	return { content: [{
		type: "text",
		text: JSON.stringify(value, null, 2)
	}] };
}
/** Create a stateless server: tools operate only on caller-supplied content. */
function createRefkeeperMcpServer(options = {}) {
	const envPrivateMode = /^(1|true|yes)$/iu.test(process.env.REFKEEPER_PRIVATE_MODE ?? "");
	const privateMode = options.privateMode === true || envPrivateMode;
	const server = new McpServer({
		name: "dsh-refkeeper",
		version
	});
	server.registerTool("ref_extract", {
		description: "Extract bibliographic candidates from supplied text. Offline; does not read or write the workspace library.",
		inputSchema: z.object({ text: z.string().min(1).max(1e5) }).strict()
	}, async ({ text }) => textResult(extractCandidates([{
		seq: 0,
		role: "user",
		text
	}])));
	server.registerTool("ref_verify", {
		description: "Verify one bibliographic claim against registries. Claim data may be sent to public registries. Set privateMode=true or REFKEEPER_PRIVATE_MODE=1 to prevent all registry requests.",
		inputSchema: verifyInputSchema
	}, async (input) => {
		const { privateMode: requestPrivateMode, ...claim } = input;
		if (![
			claim.title,
			claim.doi,
			claim.arxivId,
			claim.pmid,
			claim.pmcid,
			claim.reportNumber,
			claim.isbn,
			claim.url
		].some((value) => typeof value === "string" && value.trim() !== "")) throw new Error("Provide a title or identifier to verify.");
		const effectivePrivateMode = privateMode || requestPrivateMode === true;
		return textResult({
			...await verifyCandidate(claim, {
				...options.lookupOptions,
				privateMode: effectivePrivateMode
			}),
			privateMode: effectivePrivateMode
		});
	});
	server.registerTool("ref_export", {
		description: "Render caller-supplied StoredReference records as BibTeX, RIS, or CSL-JSON. Stateless: does not read or write workspace refs/ files.",
		inputSchema: z.object({
			format: z.enum([
				"bibtex",
				"ris",
				"csl-json"
			]),
			references: z.array(storedReferenceSchema).max(500)
		}).strict()
	}, async ({ format, references }) => textResult({
		format,
		count: references.length,
		output: renderExport(format, references)
	}));
	return server;
}
// src/mcp.ts
const isDirectExecution = () => {
	const invokedPath = process.argv[1];
	if (invokedPath === void 0) return false;
	try {
		return realpathSync(invokedPath) === realpathSync(fileURLToPath(import.meta.url));
	} catch {
		return false;
	}
};
if (isDirectExecution()) await createRefkeeperMcpServer().connect(new StdioServerTransport());
export { createRefkeeperMcpServer };
