import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const path = (file: string) => new URL(`../${file}`, import.meta.url);
const text = (file: string) => readFile(path(file), 'utf8');
const json = async (file: string) => JSON.parse(await text(file)) as Record<string, unknown>;
const ROOT = 'plugins/sentworth-social-media-scheduler';

// The plugin filed in Claude's directory, beside the Claude Code plugin at the repository's root.
describe('the plugin for Claude’s directory', () => {
  it('ST-2: its skills are the ones written in our own repository, unedited', async () => {
    const copied = (await json('data/connector-skills.json')) as unknown as { file: string; sha256: string }[];
    const folders = await readdir(path(`${ROOT}/skills/`));
    expect(copied.map((c) => c.file).sort()).toEqual(folders.map((name) => `${ROOT}/skills/${name}/SKILL.md`).sort());
    for (const { file, sha256 } of copied) {
      expect(createHash('sha256').update(await readFile(path(file))).digest('hex')).toBe(sha256);
    }
  });

  it('ST-4: has its own name, this release’s version and only the remote connector', async () => {
    const manifest = await json(`${ROOT}/.claude-plugin/plugin.json`);
    // Anthropic keeps a filed name for good, and "sentworth" is the Claude Code plugin's.
    expect(manifest.name).toBe('sentworth-social-media-scheduler');
    expect(manifest.version).toBe((await json('package.json')).version);
    expect(manifest.mcpServers).toEqual({ sentworth: { type: 'http', url: 'https://sentworth.com/mcp' } });
    // Claude's search finds a plugin only when its name, this line or its skills hold every word typed; keywords don't count.
    for (const word of ['scheduler', 'scheduling', 'manager', 'management', 'calendar', 'tweets', 'cross-post', 'videos', 'analytics']) {
      expect(manifest.description).toMatch(new RegExp(word, 'i'));
    }
  });

  it('ST-4: holds nothing Anthropic’s check stops at: no scripts, npx, keys, links or stray files', async () => {
    const files = (await readdir(path(`${ROOT}/`), { recursive: true, withFileTypes: true })).filter((f) => !f.isDirectory());
    const names = files.map((f) => `${f.parentPath}/${f.name}`.split(`${ROOT}/`)[1]?.replace(/^\/+/, ''));
    expect(names.sort()).toEqual(['.claude-plugin/icon.png', '.claude-plugin/plugin.json', 'LICENSE', 'README.md',
      'skills/cross-post-everywhere/SKILL.md', 'skills/plan-content-calendar/SKILL.md', 'skills/post-analytics/SKILL.md',
      'skills/schedule-social-posts/SKILL.md', 'skills/set-up-sentworth/SKILL.md', 'skills/write-tweets-and-threads/SKILL.md']);
    for (const name of names) {
      expect((await lstat(path(`${ROOT}/${name}`))).isSymbolicLink()).toBe(false);
      expect(await text(`${ROOT}/${name}`)).not.toMatch(/npx |SENTWORTH_KEY|sk_|\$\{/);
    }
    expect((await text(`${ROOT}/README.md`)).split(/\s+/).length).toBeGreaterThan(40);
  });

  // A plugin folder with a lockfile and no npm config makes Claude Code warn at install.
  it('is what Claude Code installs from our marketplace, not the whole repository', async () => {
    const { plugins } = (await json('.claude-plugin/marketplace.json')) as { plugins: { name: string; source: string }[] };
    expect(plugins.map(({ name, source }) => [name, source])).toEqual([['sentworth', `./${ROOT}`]]);
  });

  // The directory refuses an update whose icon file differs from the live version's (0.12.5 and 0.12.6 were): a new icon goes in by hand on its portal.
  it('ST-4: keeps the icon file of the live version, a square PNG of 512 to 2048 px', async () => {
    const icon = await readFile(path(`${ROOT}/.claude-plugin/icon.png`));
    expect(createHash('sha256').update(icon).digest('hex')).toBe('7aa9498472ae1f176c8027f446914538edc513447fafaae14eb716cd5ee648ae');
    expect(icon.subarray(1, 4).toString('latin1')).toBe('PNG');
    const width = icon.readUInt32BE(16);
    expect(icon.readUInt32BE(20)).toBe(width);
    expect(width).toBeGreaterThanOrEqual(512);
    expect(width).toBeLessThanOrEqual(2048);
  });
});
