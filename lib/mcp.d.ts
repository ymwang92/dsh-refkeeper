import { n as LookupOptions, o as verifyCandidate } from "./lookup-kamDa9zc.js";
import { t as CitekeyStrategy } from "./citekey-BeFoBHFR.js";
import { McpServer } from "@modelcontextprotocol/server";
export declare function resolveLibraryDirectory(args?: readonly string[], env?: NodeJS.ProcessEnv, cwd?: string, home?: string): string;
interface RefkeeperMcpOptions {
  /** Forces private mode on for every verification in this server process. */
  readonly privateMode?: boolean;
  /** Optional workspace root for the shared refs/ library. */
  readonly libraryDir?: string;
  /** Injectable lookup options for embedders and deterministic tests. */
  readonly lookupOptions?: Omit<LookupOptions, 'privateMode'>;
  /** Injectable verifier for deterministic tests; defaults to verifyCandidate. */
  readonly verifier?: typeof verifyCandidate;
  /** Configured citekey strategy used when ref_export omits citekeyStrategy. */
  readonly defaultCitekeyStrategy?: CitekeyStrategy;
}
/** Create the MCP server with an optional workspace-backed reference library. */
export declare function createRefkeeperMcpServer(options?: RefkeeperMcpOptions): McpServer;
export type { RefkeeperMcpOptions };