import { access, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const path = (file: string) => new URL(`../${file}`, import.meta.url);
const json = async (file: string) => JSON.parse(await readFile(path(file), 'utf8')) as Record<string, unknown>;

// Cursor's and Grok's marketplace read this manifest; the root mcp.json and skills/ are found on their own.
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

  it('SS-1: brings the Sentworth connector and the skill', async () => {
    const mcp = (await json('mcp.json')) as { mcpServers: Record<string, { url: string }> };
    expect(mcp.mcpServers.sentworth?.url).toBe('https://sentworth.com/mcp');
    await expect(access(path('skills/sentworth/SKILL.md'))).resolves.toBeUndefined();
  });
});
