import { chmod, copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import { checkAddress, DEFAULT_URL } from './client.js';
import { CliError, EXIT, KEY_HELP } from './errors.js';

export type Saved = { key?: string; url?: string };

// Where `npx sentworth` keeps the key between runs: ~/.config/sentworth/config.json, readable by this user only.
export function configPath(env: Record<string, string | undefined> = process.env, home = homedir()) {
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'sentworth', 'config.json');
}

export async function readSaved(path = configPath()): Promise<Saved> {
  try {
    const data = JSON.parse(await readFile(path, 'utf8')) as Saved;
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export async function save(path: string, saved: Saved) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(saved, null, 2)}\n`, { mode: 0o600 });
  await chmod(path, 0o600);
}

// The agents that read a skill from a folder in the home directory, and that folder.
export const SKILL_HOMES = [
  { name: 'Hermes', dir: '.hermes', after: 'Hermes finds it by itself.' },
  { name: 'OpenClaw', dir: '.openclaw', after: 'Turn it on in OpenClaw (`openclaw skills list` shows it).' },
] as const;

// The skill ships next to dist/ in the package.
export const bundledSkill = () => fileURLToPath(new URL('../skills/sentworth/SKILL.md', import.meta.url));

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

// Copies SKILL.md into each agent that is installed here; an agent that isn't is left alone.
export async function installSkill(home = homedir(), skill = bundledSkill()) {
  const lines: string[] = [];
  for (const agent of SKILL_HOMES) {
    if (!(await exists(join(home, agent.dir)))) continue;
    const target = join(home, agent.dir, 'skills', 'sentworth', 'SKILL.md');
    await mkdir(dirname(target), { recursive: true });
    await copyFile(skill, target);
    lines.push(`${agent.name}: skill saved to ${target}. ${agent.after}`);
  }
  if (!lines.length)
    lines.push(
      'No Hermes or OpenClaw here. For another agent, copy skills/sentworth/SKILL.md from github.com/sentworth/sentworth into its skills folder.',
    );
  return lines;
}

// Asks for the key without showing it as it is typed or pasted.
export function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const muted = rl as unknown as { _writeToOutput: (text: string) => void };
    let asked = false;
    muted._writeToOutput = (text: string) => {
      if (!asked) process.stdout.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
    asked = true;
  });
}

export const setupUrl = (saved: Saved, flagUrl?: string, env: Record<string, string | undefined> = process.env) =>
  (flagUrl ?? env.SENTWORTH_URL ?? saved.url ?? DEFAULT_URL).trim().replace(/\/+$/, '');

export type SetupSteps = {
  path: string;
  saved: Saved;
  options: { key?: string; url?: string };
  tty: boolean;
  env?: Record<string, string | undefined>;
  say: (text: string) => void;
  ask: (question: string) => Promise<string>;
  // How many accounts a key can post to; throws what the call said when it is not accepted.
  check: (key: string, url: string) => Promise<number>;
  store: (path: string, saved: Saved) => Promise<void>;
  install: () => Promise<string[]>;
};

const accountsWord = (n: number) => `${String(n)} account${n === 1 ? '' : 's'}`;

// `npx sentworth` with no command, or `sentworth setup`: save a key once and give the skill to Hermes and OpenClaw.
export async function runSetup(steps: SetupSteps) {
  const { path, saved, options, say } = steps;
  const url = checkAddress(setupUrl(saved, options.url, steps.env));
  let key = (options.key ?? '').trim();

  if (!key && saved.key) {
    let count: number | null = null;
    let why = '';
    try {
      count = await steps.check(saved.key, url);
    } catch (error) {
      if (!(error instanceof CliError) || error.exit === EXIT.unreachable) throw error;
      why = error.message;
    }
    if (count !== null) {
      say(`A key is saved and works (${accountsWord(count)}).`);
      if (steps.tty) {
        say('Paste a new one to replace it, or press Return to keep it.');
        key = await steps.ask('New key (Return keeps the saved one): ');
      }
      if (!key) {
        say('The saved key is kept.');
        for (const line of await steps.install()) say(line);
        return;
      }
    } else say(`A key is saved, but it was not accepted: ${why}`);
  }

  if (!key) {
    if (!steps.tty) throw new CliError(`No key given. ${KEY_HELP} Then run: npx sentworth setup --key <key>`, EXIT.usage);
    say(`${KEY_HELP}\nYou see it once there.`);
    key = await steps.ask('Paste your key: ');
  }
  if (!key) throw new CliError('No key pasted, so nothing was saved.', EXIT.usage);
  // Checked before it is saved, so a wrong key is never kept.
  const count = await steps.check(key, url);
  say(`The key works (${accountsWord(count)}).`);
  await steps.store(path, { ...saved, key, ...(url !== DEFAULT_URL ? { url } : {}) });
  say(`\nKey saved to ${path}. Every sentworth command now uses it.`);
  for (const line of await steps.install()) say(line);
  say('Next: ask your agent for a post, or run `npx sentworth --help`.');
}
