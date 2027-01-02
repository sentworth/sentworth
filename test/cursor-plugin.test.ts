import { readdir, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const path = (file: string) => new URL(`../${file}`, import.meta.url);
const json = async (file: string) => JSON.parse(await readFile(path(file), 'utf8')) as Record<string, unknown>;

const NETWORKS = ['X', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Facebook', 'Threads', 'Bluesky', 'Pinterest', 'Telegram', 'Discord'];

// Cursor's and Grok's marketplace read this manifest; the root mcp.json is found on its own.
describe('the Cursor plugin', () => {
  it('SS-1: has a valid manifest that points at files in the repository', async () => {
    const manifest = await json('.cursor-plugin/plugin.json');
    expect(manifest.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    // Only the fields Cursor documents (cursor.com/docs/reference/plugins, read 4 Dec 2026).
    const documented = ['name', 'description', 'version', 'author', 'homepage', 'repository', 'license', 'keywords', 'logo',
      'rules', 'agents', 'skills', 'commands', 'hooks', 'mcpServers'];
    expect(Object.keys(manifest).filter((key) => !documented.includes(key))).toEqual([]);
    expect(manifest.version).toBe((await json('package.json')).version);
    expect(manifest.license).toBe('MIT');
    for (const key of ['description', 'homepage', 'repository']) expect(manifest[key]).toEqual(expect.any(String));

    const logo = manifest.logo as string;
    expect(logo).not.toMatch(/^(\/|\.\.|[a-z]+:)/);
    const png = await readFile(path(logo));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));

    // Nothing here declares a variable, so no ${VAR} may appear where Cursor would expand one.
    for (const file of [manifest, await json('mcp.json')]) expect(JSON.stringify(file)).not.toMatch(/\$\{/);
  });

  it('brings the connector, placed on their server so Grok Bot shows a sign-in card', async () => {
    // Without "placement" Grok Bot never offers the sign-in (github.com/cursor/plugins/pull/438, read 31 Dec 2026).
    expect(await json('mcp.json')).toEqual({
      mcpServers: { sentworth: { type: 'http', url: 'https://sentworth.com/mcp', placement: 'server' } },
    });
  });

  it('brings only the six skills that work through the connector, never the one that asks for a key', async () => {
    const skills = (await json('.cursor-plugin/plugin.json')).skills as string;
    expect(skills).toBe('./plugins/sentworth-social-media-scheduler/skills/');
    const folders = await readdir(path(skills));
    expect(folders).toHaveLength(6);
    for (const folder of folders) {
      expect(await readFile(path(`${skills}${folder}/SKILL.md`), 'utf8')).not.toMatch(/npx |SENTWORTH_KEY|Claude|Cursor/);
    }
  });

  it('names all eleven networks and no other assistant', async () => {
    const { description } = await json('.cursor-plugin/plugin.json');
    expect(description).toMatch(/^Schedule social media posts/);
    for (const network of NETWORKS) expect(description).toContain(network);
    expect(description).not.toMatch(/Cursor|Claude/);
  });
});
