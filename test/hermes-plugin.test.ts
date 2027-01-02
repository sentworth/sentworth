import { lstat, readdir, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const path = (file: string) => new URL(`../${file}`, import.meta.url);
const text = (file: string) => readFile(path(file), 'utf8');
const json = async (file: string) => JSON.parse(await text(file)) as Record<string, unknown>;
const CLAUDE_SKILLS = 'plugins/sentworth-social-media-scheduler/skills';

// The package Hermes's plugin catalogue pins by commit (plugin-catalog/sentworth.yaml in NousResearch/hermes-agent).
describe('the Hermes plugin', () => {
  it('connects only to our address and asks Hermes to check each call with the person', async () => {
    const { mcpServers } = await json('hermes/mcp.json');
    expect(mcpServers).toEqual({ sentworth: { type: 'streamable-http', url: 'https://sentworth.com/mcp' } });
    const manifest = await json('hermes/plugin.json');
    expect(manifest.name).toBe('sentworth');
    expect(manifest.extensions).toEqual({
      'com.nousresearch.hermes': { servers: { sentworth: { trust: 'untrusted' } } },
    });
  });

  it('names all eleven networks', async () => {
    const { description } = await json('hermes/plugin.json');
    for (const network of ['X', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Facebook', 'Threads', 'Bluesky', 'Pinterest', 'Telegram', 'Discord']) {
      expect(description).toContain(network);
    }
  });

  it('has the same six skills as Claude’s plugin, word for word', async () => {
    const folders = await readdir(path('hermes/skills/'));
    expect(folders.sort()).toEqual((await readdir(path(`${CLAUDE_SKILLS}/`))).sort());
    expect(folders).toHaveLength(6);
    for (const folder of folders) {
      expect(await text(`hermes/skills/${folder}/SKILL.md`)).toBe(await text(`${CLAUDE_SKILLS}/${folder}/SKILL.md`));
    }
  });

  it('is JSON and Markdown only: no code, links out of the folder or keys', async () => {
    const files = (await readdir(path('hermes/'), { recursive: true, withFileTypes: true })).filter((f) => !f.isDirectory());
    for (const file of files) {
      const full = `${file.parentPath}/${file.name}`;
      expect(file.name).toMatch(/^LICENSE$|\.(json|md)$/);
      expect((await lstat(full)).isSymbolicLink()).toBe(false);
      expect(await readFile(full, 'utf8')).not.toMatch(/npx |SENTWORTH_KEY|sk_|\$\{/);
    }
  });
});
