import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const json = async (file: string) =>
  JSON.parse(await readFile(new URL(`../${file}`, import.meta.url), 'utf8')) as Record<string, unknown>;

// The MCP Registry's rules for a remote server, read on 1 Dec 2026 (modelcontextprotocol/registry, docs).
describe('SP-7: server.json, the MCP Registry’s listing', () => {
  it('names the assistant address as a remote server under our own domain', async () => {
    const server = await json('server.json');
    expect(server.$schema).toBe('https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
    // The name is the proved domain turned round: sentworth.com serves /.well-known/mcp-registry-auth.
    expect(server.name).toBe('com.sentworth/sentworth');
    expect(server.remotes).toEqual([{ type: 'streamable-http', url: 'https://sentworth.com/mcp' }]);
    expect(server.packages).toBeUndefined();
    const description = String(server.description);
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(100);
    for (const network of ['X', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Facebook', 'Threads', 'Bluesky', 'Pinterest', 'Telegram', 'Discord']) {
      expect(description).toContain(network);
    }
    expect(server.icons).toEqual([{ src: 'https://sentworth.com/icon.png', mimeType: 'image/png', sizes: ['512x512'] }]);
  });

  it('carries the package’s version and the same address as mcp.json', async () => {
    const [server, pack, mcp] = await Promise.all([json('server.json'), json('package.json'), json('mcp.json')]);
    expect(server.version).toBe(pack.version);
    const servers = mcp.mcpServers as Record<string, { url: string }>;
    expect((server.remotes as { url: string }[])[0]?.url).toBe(servers.sentworth?.url);
  });
});
