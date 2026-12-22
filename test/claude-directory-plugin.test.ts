import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const path = (file: string) => new URL(`../${file}`, import.meta.url);
const text = (file: string) => readFile(path(file), 'utf8');
const json = async (file: string) => JSON.parse(await text(file)) as Record<string, unknown>;
const ROOT = 'plugins/sentworth-social-media-scheduler';

// The plugin filed in Claude's directory, beside the Claude Code plugin at the repository's root.
describe('the plugin for Claude’s directory', () => {
  it('ST-2: its skill is the one our ChatGPT plugin has, unedited', async () => {
    const copied = (await json('data/connector-skill.json')) as { file: string; sha256: string };
    expect(copied.file).toBe(`${ROOT}/skills/schedule-social-posts/SKILL.md`);
    expect(createHash('sha256').update(await readFile(path(copied.file))).digest('hex')).toBe(copied.sha256);
  });

  it('ST-4: has its own name, this release’s version and only the remote connector', async () => {
    const manifest = await json(`${ROOT}/.claude-plugin/plugin.json`);
    // Anthropic keeps a filed name for good, and "sentworth" is the Claude Code plugin's.
    expect(manifest.name).toBe('sentworth-social-media-scheduler');
    expect(manifest.version).toBe((await json('package.json')).version);
    expect(manifest.mcpServers).toEqual({ sentworth: { type: 'http', url: 'https://sentworth.com/mcp' } });
    expect((manifest.description as string).length).toBeLessThanOrEqual(200);
  });

  it('ST-4: holds nothing Anthropic’s check stops at: no scripts, npx, keys, links or stray files', async () => {
    const files = (await readdir(path(`${ROOT}/`), { recursive: true, withFileTypes: true })).filter((f) => !f.isDirectory());
    const names = files.map((f) => `${f.parentPath}/${f.name}`.split(`${ROOT}/`)[1]?.replace(/^\/+/, ''));
    expect(names.sort()).toEqual(['.claude-plugin/icon.png', '.claude-plugin/plugin.json', 'LICENSE', 'README.md', 'skills/schedule-social-posts/SKILL.md']);
    for (const name of names) {
      expect((await lstat(path(`${ROOT}/${name}`))).isSymbolicLink()).toBe(false);
      expect(await text(`${ROOT}/${name}`)).not.toMatch(/npx |SENTWORTH_KEY|sk_|\$\{/);
    }
    expect((await text(`${ROOT}/README.md`)).split(/\s+/).length).toBeGreaterThan(40);
  });

  // The directory takes the listing icon once, at the first submission.
  it('ST-4: has a square PNG icon of 512 to 2048 px', async () => {
    const icon = await readFile(path(`${ROOT}/.claude-plugin/icon.png`));
    expect(icon.subarray(1, 4).toString('latin1')).toBe('PNG');
    const width = icon.readUInt32BE(16);
    expect(icon.readUInt32BE(20)).toBe(width);
    expect(width).toBeGreaterThanOrEqual(512);
    expect(width).toBeLessThanOrEqual(2048);
  });
});
