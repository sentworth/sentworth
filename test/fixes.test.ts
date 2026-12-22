import { mkdtemp, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { readPostFlags, unknownCommand } from '../src/args.js';
import { checkAddress, makeClient, settingsFrom, unwrap } from '../src/client.js';
import * as run from '../src/commands.js';
import { CliError, EXIT, KEY_HELP } from '../src/errors.js';
import { tooOld } from '../src/node-version.js';
import { printRules, printUpload, wallClock } from '../src/output.js';
import { runSetup, type SetupSteps } from '../src/setup.js';
import { checkFile } from '../src/upload.js';

const BASE = 'https://sentworth.test';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const ID = '3f8a2b3c-1111-4222-8333-444455556666';
const ACCOUNT = '9a8b7c6d-1111-4222-8333-444455556666';

function context(json = false, sleep?: (ms: number) => Promise<void>) {
  const lines: string[] = [];
  const ctx: run.Context = {
    client: makeClient({ key: 'sw_live_test', url: BASE }, undefined, sleep),
    baseUrl: BASE,
    json,
    print: (text) => lines.push(text),
  };
  return { ctx, lines };
}

const caught = async (work: () => Promise<unknown>) => work().then(() => null, (error: CliError) => error);

const accountsAnswer = (over: object = {}) => ({
  accounts: [
    { id: ACCOUNT, network: 'linkedin', name: 'Ada Lovelace', kind: 'profile', state: 'connected', groups: [], usual_times: [], posts_left_today: null, daily_limit: null, waits_for_yes: false },
    { id: 'a2', network: 'x', name: '@ada', kind: 'profile', state: 'connected', groups: [], usual_times: [], posts_left_today: null, daily_limit: null, waits_for_yes: false },
  ],
  groups: [], time_zone: 'Asia/Tbilisi', time_now: 'now', networks_in_review: [], next_step: null, x_posts_left_today: 10, tiktok_posts_left_today: null, ...over,
});

const post = (over: object = {}) => ({
  id: ID, state: 'active', word: 'scheduled', made_by: { kind: 'program', name: 'cli' }, made_with_ai: false,
  created_at: '2027-03-01T08:00:00Z', time: '2027-03-20T06:00:00.000Z', time_zone: 'Asia/Tbilisi',
  parts: [{ text: 'hi', media: [] }], accounts: [ACCOUNT],
  lines: [{ account_id: ACCOUNT, network: 'linkedin', handle: null, part: 0, state: 'scheduled', words: 'hi', reason: null, link: null, due_at: null, ended_at: null, try_number: 0 }],
  link: null, do_not_hand_over_again: false, note: null, can_change: true, warnings: [], choices: [], own_texts: [], ...over,
});

describe('F110: the key only travels over https', () => {
  it('refuses http and other addresses before any call, with exit 2', () => {
    for (const url of ['http://sentworth.com', 'http://example.com', 'ftp://x.test', 'not a url']) {
      expect(() => settingsFrom({ key: 'k', url })).toThrowError(expect.objectContaining({ exit: EXIT.usage }));
      expect(() => settingsFrom({ key: 'k' }, { SENTWORTH_URL: url })).toThrowError(expect.objectContaining({ exit: EXIT.usage }));
    }
    expect(() => settingsFrom({ key: 'k', url: 'http://sentworth.com' })).toThrow(/unencrypted/);
  });

  it('lets localhost and 127.0.0.1 use http, and https anywhere', () => {
    expect(checkAddress('http://localhost:3000')).toBe('http://localhost:3000');
    expect(checkAddress('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(checkAddress('https://sentworth.com')).toBe('https://sentworth.com');
    expect(() => checkAddress('http://localhost.evil.test')).toThrow();
  });

  it('says "That address is not Sentworth" when the answer is not Sentworth’s', async () => {
    server.use(http.get(`${BASE}/v1/accounts`, () => new HttpResponse('<html>Not here</html>', { status: 404, headers: { 'content-type': 'text/html' } })));
    const error = await caught(async () => unwrap(await context().ctx.client.GET('/v1/accounts')));
    expect(error?.message).toContain('That address is not Sentworth');
    expect(error?.exit).toBe(EXIT.usage);
  });

  it('reads a proxy’s 429 with no code as a slow-down, not a wrong address', async () => {
    server.use(http.get(`${BASE}/v1/accounts`, () => new HttpResponse('slow down', { status: 429, headers: { 'retry-after': '30' } })));
    const error = await caught(async () => unwrap(await context().ctx.client.GET('/v1/accounts')));
    expect(error?.exit).toBe(EXIT.slowDown);
  });
});

describe('F105: a refusal says every reason', () => {
  const refusal = {
    code: 'refused', message: 'Threads would refuse this post.',
    details: { problems: [
      { level: 'block', message: 'threads, @sentworth: 601 of 500. Shorten it.' },
      { level: 'block', message: 'threads, @sentworth: Part 2 is 501 of 500. Shorten it.' },
      { level: 'warn', message: 'No picture.' },
    ] },
  };

  it('prints each problem and keeps the server’s body for --json', async () => {
    server.use(http.post(`${BASE}/v1/posts`, () => HttpResponse.json(refusal, { status: 409 })));
    const error = await caught(() => run.post(context().ctx, { text: 'x', network: 'threads', now: true }));
    expect(error?.exit).toBe(EXIT.refused);
    expect(error?.message).toContain('Threads would refuse this post.');
    expect(error?.message).toContain('threads, @sentworth: 601 of 500. Shorten it.');
    expect(error?.message).toContain('Part 2 is 501 of 500. Shorten it.');
    expect(error?.message).toContain('Warning: No picture.');
    expect(error?.body).toEqual(refusal);
  });
});

describe('F19, F20, F22', () => {
  it('names an unknown command and lists the commands', () => {
    const error = unknownCommand('nonsense', ['setup', 'accounts', 'post']);
    expect(error.exit).toBe(EXIT.usage);
    expect(error.message).toBe('No such command: nonsense\nCommands: setup, accounts, post. Run “sentworth --help” for what each does.');
  });

  it('tells a known command named after its options to go first', () => {
    expect(unknownCommand('accounts', ['setup', 'accounts']).message).toContain('Put the command first');
  });

  it('says in one line when Node is too old', () => {
    expect(tooOld('20.18.0')).toBe('Sentworth needs Node 22 or newer, and this is Node 20.18.0. Install a newer Node, then run it again.');
    expect(tooOld('22.0.0')).toBeNull();
    expect(tooOld('26.13.0')).toBeNull();
  });

  it('uses one wording for where a key is made', async () => {
    expect(KEY_HELP).toBe('In Sentworth, open Assistants and programs, choose Skill and command line, and press Make a key.');
    expect(() => settingsFrom({}, {})).toThrow(KEY_HELP);
    server.use(http.get(`${BASE}/v1/accounts`, () => HttpResponse.json({ code: 'UNAUTHORIZED', status: 401 }, { status: 401 })));
    const error = await caught(async () => unwrap(await context().ctx.client.GET('/v1/accounts')));
    expect(error?.message).toContain(KEY_HELP);
  });
});

describe('F104: a key already saved', () => {
  const steps = (over: Partial<SetupSteps> = {}) => {
    const said: string[] = [];
    const stored: object[] = [];
    const base: SetupSteps = {
      path: '/x/config.json', saved: { key: 'old' }, options: {}, tty: true, env: {},
      say: (text) => said.push(text), ask: async () => '', check: async () => 8,
      store: async (_path, saved) => void stored.push(saved), install: async () => ['skills done'],
    };
    return { said, stored, steps: { ...base, ...over } };
  };

  it('says the saved key works and keeps it on Return', async () => {
    const t = steps();
    await runSetup(t.steps);
    expect(t.said).toContain('A key is saved and works (8 accounts).');
    expect(t.said).toContain('Paste a new one to replace it, or press Return to keep it.');
    expect(t.said).toContain('The saved key is kept.');
    expect(t.stored).toEqual([]);
  });

  it('replaces it when a new one is pasted, after checking it', async () => {
    const checked: string[] = [];
    const t = steps({ ask: async () => 'new', check: async (key) => (checked.push(key), 1) });
    await runSetup(t.steps);
    expect(checked).toEqual(['old', 'new']);
    expect(t.stored).toEqual([{ key: 'new' }]);
  });

  it('does not ask when there is nobody to ask', async () => {
    const t = steps({ tty: false, ask: () => Promise.reject(new Error('asked')) });
    await runSetup(t.steps);
    expect(t.said).toContain('A key is saved and works (8 accounts).');
  });

  it('says a saved key was not accepted and asks for a new one', async () => {
    const t = steps({ check: async (key) => { if (key === 'old') throw new CliError('No such key.', EXIT.key); return 2; }, ask: async () => 'fresh' });
    await runSetup(t.steps);
    expect(t.said).toContain('A key is saved, but it was not accepted: No such key.');
    expect(t.stored).toEqual([{ key: 'fresh' }]);
  });

  it('refuses an http address before any check', async () => {
    const check = vi.fn(async () => 1);
    await expect(runSetup(steps({ options: { key: 'k', url: 'http://example.com' }, check }).steps)).rejects.toMatchObject({ exit: EXIT.usage });
    expect(check).not.toHaveBeenCalled();
  });
});

describe('F106: rules in plain words', () => {
  it('prints names, megabytes and seconds', () => {
    const text = printRules({ networks: [
      { network: 'instagram', name: 'Instagram', replies: 'first_comment', part_gap_ms: 60000, daily_posts: 100, account_gap_ms: null, always_asks_first: false,
        rules: { limit: 2200, imageBytes: 5242880, dailyPosts: 100, reel: { shortestMs: 3000, longestMs: 900000, bytes: 314572800 } } },
    ] } as never);
    expect(text).toContain('Most characters: 2200');
    expect(text).toContain('Biggest picture: 5 MB');
    expect(text).toContain('Reel:');
    expect(text).toContain('Shortest video: 3 seconds');
    expect(text).toContain('Longest video: 15 minutes');
    expect(text).toContain('Biggest file: 300 MB');
    expect(text.match(/Posts per account/g)).toHaveLength(1);
    expect(text).not.toMatch(/shortLimit|imageBytes|Ms|\{/);
  });
});

describe('X refuses fancy letters', () => {
  it('says so in the rules, old names and plain', () => {
    const x = { network: 'x', name: 'X', replies: 'thread', part_gap_ms: 60000, daily_posts: 15, account_gap_ms: null, always_asks_first: false };
    expect(printRules({ networks: [{ ...x, rules: { fancyLetters: false } }] } as never)).toContain(
      'Fancy letters (bold, italic, script): refused, write in normal letters',
    );
    expect(printRules({ networks: [{ ...x, rules: {}, limits: { fancy_letters_allowed: false } }] } as never)).toContain(
      'Fancy letters (bold, italic, script): refused, write in normal letters',
    );
  });
});

describe('Instagram’s @mentions', () => {
  it('has its limit named, from the plain figures and from the older ones', () => {
    const instagram = { name: 'Instagram', replies: 'first_comment' };
    for (const figures of [{ rules: {}, limits: { max_mentions: 20 } }, { rules: { mentions: 20 } }])
      expect(printRules({ networks: [{ ...instagram, ...figures }] } as never)).toContain('Most @mentions: 20');
  });
});

describe('Telegram channels', () => {
  it('reads telegram as a network and says its second part is a second message', () => {
    expect(readPostFlags({ text: 'a', network: 'Telegram', draft: true }).networks).toEqual(['telegram']);
    const text = printRules({ networks: [
      { network: 'telegram', name: 'Telegram', replies: 'first_comment', part_gap_ms: 60000, daily_posts: 50, account_gap_ms: null, always_asks_first: false,
        rules: { limit: 4096, captionLimit: 1024, dailyPosts: 50, gapMs: 3000 } },
    ] } as never);
    expect(text).toContain('Later parts: the second part is a second message in the channel.');
    expect(text).toContain('Most characters under a picture or video: 1024');
    expect(text).toContain('Gap between messages in a channel: 3 seconds.');
    expect(text).not.toContain('first comment');
  });
});

describe('Discord channels', () => {
  it('reads discord as a network and says its second part is a second message', () => {
    expect(readPostFlags({ text: 'a', network: 'Discord', draft: true }).networks).toEqual(['discord']);
    const text = printRules({ networks: [
      { network: 'discord', name: 'Discord', replies: 'first_comment', part_gap_ms: 60000, daily_posts: null, account_gap_ms: null, always_asks_first: false,
        rules: { limit: 2000, maxFiles: 10, gapMs: 2000 } },
    ] } as never);
    expect(text).toContain('Later parts: the second part is a second message in the channel.');
    expect(text).toContain('Gap between messages in a channel: 2 seconds.');
    expect(text).not.toContain('first comment');
  });
});

describe('F107: times as the wall clock', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  it('prints the person’s zone, with the year when it is not this year', () => {
    expect(wallClock('2027-03-20T06:00:00.000Z', 'Asia/Tbilisi', now)).toBe('Sat 20 Mar 2027, 10:00 (Tbilisi time)');
    expect(wallClock('2026-12-02T09:30:00+04:00', 'Asia/Tbilisi', now)).toBe('Wed 2 Dec, 09:30 (Tbilisi time)');
    expect(wallClock('2026-12-02T00:05:00Z', null, now)).toBe('Wed 2 Dec, 00:05 (UTC)');
  });

  it('get prints it and --json keeps the instant', async () => {
    server.use(
      http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(post())),
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
    );
    const words = context();
    await run.get(words.ctx, ID);
    expect(words.lines[0]).toContain('10:00 (Tbilisi time)');
    expect(words.lines[0]).not.toContain('06:00:00');
    const machine = context(true);
    await run.get(machine.ctx, ID);
    expect(JSON.parse(machine.lines[0] ?? '').time).toBe('2027-03-20T06:00:00.000Z');
  });
});

describe('F108: accounts in list and get', () => {
  it('prints LinkedIn’s account name in get and list, and a draft’s accounts', async () => {
    server.use(
      http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(post({ time: null, time_zone: null, word: 'draft', state: 'draft', lines: [], accounts: [ACCOUNT, 'a2'] }))),
      http.get(`${BASE}/v1/posts/${ACCOUNT}`, () => HttpResponse.json(post())),
      http.get(`${BASE}/v1/posts`, () => HttpResponse.json({ total: 1, next_offset: null, posts: [
        { id: ID, state: 'active', word: 'scheduled', made_by: { kind: 'person', name: null }, made_with_ai: false, time: '2027-03-20T06:00:00.000Z', text: 'hi', parts: 1, do_not_hand_over_again: false,
          accounts: [{ account_id: ACCOUNT, network: 'linkedin', handle: null, state: 'scheduled' }] },
      ] })),
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
    );
    const draft = context();
    await run.get(draft.ctx, ID);
    expect(draft.lines[0]).toContain('Goes to: linkedin Ada Lovelace, x @ada.');
    const live = context();
    await run.get(live.ctx, ACCOUNT);
    expect(live.lines[0]).toContain('linkedin Ada Lovelace, Scheduled');
    const listed = context();
    await run.list(listed.ctx, {});
    expect(listed.lines[0]).toContain('linkedin Ada Lovelace');
    expect(listed.lines[0]).toContain('Sat 20 Mar 2027, 10:00 (Tbilisi time)');
  });
});

describe('F109: wrong input is refused here, with exit 2', () => {
  const nothingSent = async (work: (ctx: run.Context) => Promise<unknown>, message: RegExp) => {
    const error = await caught(() => work(context().ctx));
    expect(error?.exit).toBe(EXIT.usage);
    expect(error?.message).toMatch(message);
  };

  it('checks tabs, states, makers, networks, numbers and ids before a call', async () => {
    await nothingSent((c) => run.list(c, { tab: 'nope' }), /“nope” is not a tab. Use one of: all, drafts, attention, sent/);
    await nothingSent((c) => run.list(c, { state: ['arrived', 'soon'] }), /“soon” is not a state/);
    await nothingSent((c) => run.list(c, { 'made-by': 'robot' }), /“robot” is not a kind of maker/);
    await nothingSent((c) => run.list(c, { network: 'mastodon' }), /“mastodon” is not a network here/);
    await nothingSent((c) => run.list(c, { limit: '0' }), /--limit must be a whole number from 1 to 100/);
    await nothingSent((c) => run.list(c, { limit: '101' }), /--limit/);
    await nothingSent((c) => run.list(c, { offset: '-1' }), /--offset/);
    await nothingSent((c) => run.rules(c, 'mastodon'), /“mastodon” is not a network here/);
    await nothingSent((c) => run.get(c, 'not-an-id'), /“not-an-id” is not a post id/);
    await nothingSent((c) => run.cancel(c, 'p1'), /is not a post id/);
  });

  it('refuses an empty file, also on the way to a post, before any call', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sw-'));
    const empty = join(dir, 'a.png');
    await writeFile(empty, '');
    expect((await caught(() => checkFile(empty)))?.message).toContain('is empty');
    await nothingSent((c) => run.upload(c, empty), /a\.png is empty/);
    await nothingSent((c) => run.post(c, { text: 'hi', network: 'x', now: true, picture: empty }), /a\.png is empty/);
  });
});

describe('F112: slow down', () => {
  const slow = (seconds: string) => new HttpResponse(JSON.stringify({ code: 'TOO_MANY_REQUESTS', status: 429, message: 'Too many asks: this key may make 10 a second. Ask again in 1 second.' }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': seconds } });

  it('waits a short Retry-After and tries once more', async () => {
    let calls = 0;
    server.use(http.get(`${BASE}/v1/accounts`, () => (++calls === 1 ? slow('1') : HttpResponse.json(accountsAnswer()))));
    const sleep = vi.fn(async () => undefined);
    const { ctx } = context(false, sleep);
    expect(await run.accounts(ctx)).toBe(EXIT.ok);
    expect(calls).toBe(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it('does not wait a long one, and says it once', async () => {
    let calls = 0;
    server.use(http.get(`${BASE}/v1/accounts`, () => (++calls, slow('12'))));
    const sleep = vi.fn(async () => undefined);
    const error = await caught(() => run.accounts(context(false, sleep).ctx));
    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
    expect(error?.exit).toBe(EXIT.slowDown);
    expect(error?.message).toBe('Too many asks: this key may make 10 a second. Ask again in 1 second.');
  });

  it('tries only once more', async () => {
    let calls = 0;
    server.use(http.get(`${BASE}/v1/accounts`, () => (++calls, slow('1'))));
    const error = await caught(() => run.accounts(context(false, async () => undefined).ctx));
    expect(calls).toBe(2);
    expect(error?.exit).toBe(EXIT.slowDown);
  });
});

describe('F114: upload’s edges', () => {
  it('does not take webm, which Sentworth’s own check does not read', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sw-'));
    const file = join(dir, 'a.webm');
    await writeFile(file, 'x');
    const error = await caught(() => checkFile(file));
    expect(error?.exit).toBe(EXIT.usage);
    expect(error?.message).toContain('png, jpg, gif, webp, mp4, mov)');
  });

  it('refuses a picture over 50 MB before a call, and still lets a video that size through', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sw-'));
    const big = join(dir, 'big.jpg');
    const clip = join(dir, 'clip.mp4');
    for (const file of [big, clip]) {
      await writeFile(file, '');
      await truncate(file, 51 * 1024 ** 2);
    }
    expect((await caught(() => checkFile(big)))?.message).toContain('bigger than the 50 MB a picture can be');
    expect(await checkFile(clip)).toMatchObject({ type: 'video/mp4' });
    expect((await caught(() => run.upload(context().ctx, big)))?.exit).toBe(EXIT.usage);
  });

  it('says anyone with the drop link can add files', () => {
    const text = printUpload({ url: 'https://sentworth.com/drop/abc', expires_at: 'later', max_bytes: 500 * 1024 ** 2, dropped: [] });
    expect(text.split('\n')[1]).toBe('Anyone with this link can add files.');
  });
});
