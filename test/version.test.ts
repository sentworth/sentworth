import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const text = (file: string) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const versionOf = async (file: string) => (JSON.parse(await text(file)) as { version: string }).version;

describe('the release’s version', () => {
  it('is the same in the package, the plugin, the Registry file and the command', async () => {
    const version = await versionOf('package.json');
    expect(await versionOf('.claude-plugin/plugin.json')).toBe(version);
    expect(await versionOf('server.json')).toBe(version);
    expect(await text('src/main.ts')).toContain(`.version('${version}')`);
  });

  // ClawHub's scan calls a skill suspicious when it runs `npx sentworth` with no version (1 Dec 2026).
  it('is pinned on every npx command in the skill', async () => {
    const version = await versionOf('package.json');
    const commands = (await text('skills/sentworth/SKILL.md')).match(/npx sentworth\S*/g) ?? [];
    expect(commands.length).toBeGreaterThan(0);
    expect(new Set(commands.map((c) => c.replace(/[`.,)]+$/, '')))).toEqual(new Set([`npx sentworth@${version}`]));
    expect(await text('scripts/skill-template.md')).not.toMatch(/npx sentworth(?!@\{\{version\}\})/);
  });
});
