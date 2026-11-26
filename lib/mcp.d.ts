import { n as LookupOptions } from "./lookup-kamDa9zc.js";
import { McpServer } from "@modelcontextprotocol/server";
interface RefkeeperMcpOptions {
  /** Forces private mode on for every verification in this server process. */
  readonly privateMode?: boolean;
  /** Injectable lookup options for embedders and deterministic tests. */
  readonly lookupOptions?: Omit<LookupOptions, 'privateMode'>;
}
/** Create a stateless server: tools operate only on caller-supplied content. */
export declare function createRefkeeperMcpServer(options?: RefkeeperMcpOptions): McpServer;
export type { RefkeeperMcpOptions };