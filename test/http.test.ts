import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import * as run from '../src/commands.js';
import { makeClient, settingsFrom } from '../src/client.js';
import { CliError, EXIT } from '../src/errors.js';

const BASE = 'https://sentworth.test';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const X = '3f8a2b3c-1111-4222-8333-444455556666';
const P1 = '5b1c9d2e-1111-4222-8333-444455556666';

function context(json = false) {
  const lines: string[] = [];
  const ctx: run.Context = {
    client: makeClient({ key: 'sw_live_test', url: BASE }),
    baseUrl: BASE,
    json,
    print: (text) => lines.push(text),
  };
  return { ctx, lines };
}

const post = (over: object = {}) => ({
  id: P1, state: 'draft', word: 'draft', made_by: { kind: 'program', name: 'cli' }, made_with_ai: false,
  created_at: '2026-11-13T08:00:00Z', time: null, time_zone: null,
  parts: [{ text: 'one', media: [] }, { text: 'two', media: [] }], accounts: [X], lines: [], link: null,
  do_not_hand_over_again: false, note: null, can_change: true, warnings: [], choices: [], own_texts: [], ...over,
});
const saved = (over: object = {}) => ({
  post: post(), post_ids: [P1], already_made: false, waiting_for_yes: false, saved_as_draft: false, note: null, warnings: [], saved_not_sent: false, next_step: null, ...over,
});

describe('settings', () => {
  it('reads the key and address from flags, then the environment, with a default address', () => {
    expect(settingsFrom({ key: 'a' }, { SENTWORTH_KEY: 'b' })).toEqual({ key: 'a', url: 'https://sentworth.com' });
    expect(settingsFrom({}, { SENTWORTH_KEY: 'b', SENTWORTH_URL: 'http://localhost:3000/' })).toEqual({ key: 'b', url: 'http://localhost:3000' });
    expect(() => settingsFrom({}, {})).toThrow(/No key/);
  });
});

describe('post', () => {
  it('hands a two-part thread in as a draft with the key and a reference', async () => {
    let body: Record<string, unknown> = {};
    let auth = '';
    server.use(
      http.post(`${BASE}/v1/posts`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        auth = request.headers.get('authorization') ?? '';
        return HttpResponse.json(saved());
      }),
    );
    const { ctx, lines } = context();
    const code = await run.post(ctx, { part: ['one', 'two'], account: [X], draft: true, reference: 'r-1' });
    expect(code).toBe(EXIT.ok);
    expect(auth).toBe('Bearer sw_live_test');
    expect(body).toEqual({ parts: [{ text: 'one' }, { text: 'two' }], account_ids: [X], draft: true, reference: 'r-1' });
    expect(lines.join('\n')).toContain('Reference: r-1.');
  });

  it('sends the same reference on a retry and a fresh one otherwise', async () => {
    const seen: string[] = [];
    server.use(
      http.post(`${BASE}/v1/posts`, async ({ request }) => {
        seen.push(((await request.json()) as { reference: string }).reference);
        return HttpResponse.json(saved());
      }),
    );
    const base = { text: 'hi', network: 'x', now: true };
    await run.post(context().ctx, { ...base, reference: 'same' });
    await run.post(context().ctx, { ...base, reference: 'same' });
    await run.post(context().ctx, base);
    await run.post(context().ctx, base);
    expect(seen[0]).toBe('same');
    expect(seen[1]).toBe('same');
    expect(seen[2]).not.toBe(seen[3]);
    expect(seen[2]).toMatch(/^cli-/);
  });

  it('prints a kept post as saved, not sent, with its link once, and --json carries both fields', async () => {
    const says = 'Saved, not sent: no x account is connected yet, so nothing went out. Show the person this link: they connect one and press Post it now.';
    const link = `https://sentworth.com/start/connect?post=${P1}`;
    const dropped = 'The time was not kept: a saved post has no time, and goes out when the person presses Post it now.';
    const keptPost = post({
      parts: [{ text: 'hi', media: [] }],
      note: `${says} ${link}`,
      warnings: [dropped],
      saved_not_sent: true,
      wanted_networks: ['x'],
      next_step: { says, link },
    });
    const kept = saved({ post: keptPost, saved_as_draft: true, warnings: [dropped], saved_not_sent: true, next_step: { says, link } });
    server.use(
      http.get(`${BASE}/v1/accounts`, () =>
        HttpResponse.json({ accounts: [], groups: [], time_zone: 'Asia/Tbilisi', time_now: 'now', networks_in_review: [], next_step: null, saved_posts: [], x_posts_left_today: 10, tiktok_posts_left_today: null }),
      ),
      http.post(`${BASE}/v1/posts`, () => HttpResponse.json(kept)),
      http.get(`${BASE}/v1/posts/${P1}`, () => HttpResponse.json(keptPost)),
    );
    const plain = context();
    expect(await run.post(plain.ctx, { text: 'hi', network: 'x', at: '2026-12-20T09:30', reference: 'r-k' })).toBe(EXIT.ok);
    const text = plain.lines.join('\n');
    expect(text).toContain('Saved, not sent: nothing went out.');
    expect(text.split(link)).toHaveLength(2);
    expect(text.split(says)).toHaveLength(2);
    expect(text).toContain(`Warning: ${dropped}`);
    expect(text).not.toMatch(/Scheduled|Goes out/);

    const json = context(true);
    await run.post(json.ctx, { text: 'hi', network: 'x', now: true, reference: 'r-k' });
    expect(JSON.parse(json.lines.join(''))).toMatchObject({ reference: 'r-k', saved_not_sent: true, next_step: { says, link } });

    const got = context();
    expect(await run.get(got.ctx, P1)).toBe(EXIT.ok);
    const shown = got.lines.join('\n');
    expect(shown).toContain(`Post ${P1}: Saved, not sent.`);
    expect(shown).toContain('Networks it asked for: x.');
    expect(shown.split(link)).toHaveLength(2);
  });

  it('sends nothing when the time rule is broken', async () => {
    const { ctx } = context();
    await expect(run.post(ctx, { text: 'hi', network: 'x' })).rejects.toMatchObject({ exit: EXIT.usage });
  });

  it('looks an account up by name, passes an https picture, and sets made_with_ai', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.get(`${BASE}/v1/accounts`, () =>
        HttpResponse.json({ accounts: [{ id: X, network: 'x', name: '@me', kind: 'profile', state: 'connected', groups: [], usual_times: [], posts_left_today: null, daily_limit: null, waits_for_yes: false }], groups: [], time_zone: 'Asia/Tbilisi', time_now: 'now', networks_in_review: [], next_step: null, x_posts_left_today: 10, tiktok_posts_left_today: null }),
      ),
      http.post(`${BASE}/v1/posts`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(saved());
      }),
    );
    await run.post(context().ctx, { text: 'hi', account: '@me', picture: 'https://example.com/a.png', 'next-usual-time': true, 'made-with-ai': true });
    expect(body).toMatchObject({ account_ids: [X], media: [{ url: 'https://example.com/a.png' }], next_usual_time: true, made_with_ai: true });
  });

  it('sends each --alt with the --picture in the same place, and skips an empty one', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${BASE}/v1/posts`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(saved());
      }),
    );
    await run.post(context().ctx, { text: 'hi', network: 'x', picture: [P1, 'https://example.com/b.png', X], alt: [' A red door ', '', 'A green hill'], draft: true });
    expect(body).toMatchObject({
      media: [{ media_id: P1, alt_text: 'A red door' }, { url: 'https://example.com/b.png' }, { media_id: X, alt_text: 'A green hill' }],
    });
  });

  it('refuses more --alt than --picture, and one over 1,000 characters, before any call', async () => {
    const { ctx } = context();
    await expect(run.post(ctx, { text: 'hi', network: 'x', picture: P1, alt: ['one', 'two'], draft: true })).rejects.toMatchObject({ exit: EXIT.usage });
    await expect(run.post(ctx, { text: 'hi', network: 'x', picture: P1, alt: 'a'.repeat(1001), draft: true })).rejects.toMatchObject({ exit: EXIT.usage });
  });

  it('exits 6 and says "Sent, not confirmed" for a post that may be live', async () => {
    server.use(http.get(`${BASE}/v1/posts/${P1}`, () => HttpResponse.json(post({ word: 'not_confirmed', do_not_hand_over_again: true }))));
    const { ctx, lines } = context();
    expect(await run.get(ctx, P1)).toBe(EXIT.notConfirmed);
    expect(lines.join('\n')).toContain('Sent, not confirmed');
  });

  it('prints the answer as JSON with the reference when asked', async () => {
    server.use(http.post(`${BASE}/v1/posts`, () => HttpResponse.json(saved())));
    const { ctx, lines } = context(true);
    await run.post(ctx, { text: 'hi', network: 'x', draft: true, reference: 'j-1' });
    expect(JSON.parse(lines[0]!)).toMatchObject({ reference: 'j-1', post: { id: P1 } });
  });
});

describe('answers that are not good', () => {
  const failing = async (status: number, body: object, headers: Record<string, string> = {}) => {
    server.use(http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(body, { status, headers })));
    return run.accounts(context().ctx).then(() => null, (error: CliError) => error);
  };

  it('maps a refused key, a slow-down and a refusal to words and exit codes', async () => {
    expect(await failing(401, { code: 'unauthorized', message: 'No such key.', details: {} })).toMatchObject({ exit: EXIT.key, message: 'No such key.' });
    const slow = await failing(429, { code: 'too_many_requests', message: 'Too many asks.', details: {} }, { 'retry-after': '12' });
    expect(slow).toMatchObject({ exit: EXIT.slowDown });
    expect(slow?.message).toContain('12 seconds');
    expect(await failing(409, { code: 'refused', message: 'This was refused: no.', details: {} })).toMatchObject({ exit: EXIT.refused, message: 'This was refused: no.' });
  });
});

describe('list, rules, cancel', () => {
  it('sends the filters as query words', async () => {
    let url = new URL(BASE);
    server.use(http.get(`${BASE}/v1/posts`, ({ request }) => {
      url = new URL(request.url);
      return HttpResponse.json({ posts: [], total: 0, next_offset: null });
    }));
    const { ctx, lines } = context();
    await run.list(ctx, { network: ['x', 'bluesky'], words: 'launch', limit: '5' });
    expect(url.searchParams.getAll('network')).toEqual(['x', 'bluesky']);
    expect(url.searchParams.get('words')).toBe('launch');
    expect(url.searchParams.get('limit')).toBe('5');
    expect(lines[0]).toBe('No posts match.');
  });

  it('prints a network’s rules and cancels a post', async () => {
    server.use(
      http.get(`${BASE}/v1/networks/x/rules`, () => HttpResponse.json({ networks: [{ network: 'x', name: 'X', replies: 'thread', part_gap_ms: 60000, daily_posts: null, account_gap_ms: null, rules: { shortLimit: 280 }, always_asks_first: false }] })),
      http.delete(`${BASE}/v1/posts/${P1}`, () => HttpResponse.json({ done: true })),
    );
    const { ctx, lines } = context();
    await run.rules(ctx, 'X');
    await run.cancel(ctx, P1);
    expect(lines[0]).toContain('Most characters: 280');
    expect(lines[1]).toBe(`Cancelled post ${P1}.`);
  });
});

describe('upload', () => {
  it('puts a file on the drop page and waits for the check', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sw-'));
    const file = join(dir, 'a.png');
    await writeFile(file, Buffer.from('not really a picture'));
    const calls: string[] = [];
    let checks = 0;
    server.use(
      http.post(`${BASE}/v1/uploads`, () => {
        checks += 1;
        return HttpResponse.json({
          url: `${BASE}/drop/tok-123456789012345678901`,
          expires_at: 'later',
          max_bytes: 500 * 1024 ** 2,
          dropped: checks < 2 ? [] : [{ media_id: 'm1', file_name: 'a.png', state: checks < 3 ? 'checking' : 'ready', refusal: null }],
        });
      }),
      http.post(`${BASE}/api/drop/start`, async ({ request }) => {
        calls.push('start');
        expect(await request.json()).toMatchObject({ token: 'tok-123456789012345678901', fileName: 'a.png', type: 'image/png' });
        return HttpResponse.json({ mediaId: 'm1', key: 'k1' });
      }),
      http.post(`${BASE}/api/drop/sign`, async ({ request }) => {
        const { request: r } = (await request.json()) as { request: { op: string } };
        calls.push(`sign:${r.op}`);
        return HttpResponse.json({ url: `https://r2.test/${r.op}` });
      }),
      http.post('https://r2.test/start', () => new HttpResponse('<InitiateMultipartUploadResult><UploadId>u1</UploadId></InitiateMultipartUploadResult>')),
      http.put('https://r2.test/part', () => new HttpResponse(null, { headers: { etag: '"e1"' } })),
      http.post('https://r2.test/finish', async ({ request }) => {
        expect(await request.text()).toContain('<ETag>"e1"</ETag>');
        return new HttpResponse('<ok/>');
      }),
      http.post(`${BASE}/api/drop/finish`, () => {
        calls.push('finish');
        return HttpResponse.json({});
      }),
    );
    const { ctx, lines } = context();
    expect(await run.upload({ ...ctx, fetch: (...a) => fetch(...a) }, file)).toBe(EXIT.ok);
    expect(calls).toEqual(['start', 'sign:start', 'sign:part', 'sign:finish', 'finish']);
    expect(lines[0]).toContain('--picture m1');
  });

  it('refuses a file type it does not take', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sw-'));
    const file = join(dir, 'a.txt');
    await writeFile(file, 'x');
    await expect(run.upload(context().ctx, file)).rejects.toMatchObject({ exit: EXIT.usage });
  });
});

describe('results and who can watch a YouTube video', () => {
  const YT = '7c2d0e3f-1111-4222-8333-444455556666';
  const list = {
    time_zone: 'Asia/Tbilisi', time_now: '2026-12-01T10:00:00+04:00', groups: [{ name: 'Video', account_ids: [YT] }],
    networks_in_review: [], next_step: null, x_posts_left_today: 10, tiktok_posts_left_today: null,
    accounts: [
      { id: X, network: 'x', name: '@me', state: 'connected', waits_for_yes: false, posts_left_today: null, groups: [], usual_times: [] },
      { id: YT, network: 'youtube', name: 'My channel', state: 'connected', waits_for_yes: false, posts_left_today: null, groups: ['Video'], usual_times: [] },
    ],
  };

  it('asks /v1/results with the network, the account by name and the limit, and prints the numbers', async () => {
    let query = '';
    server.use(
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(list)),
      http.get(`${BASE}/v1/results`, ({ request }) => {
        query = new URL(request.url).search;
        return HttpResponse.json({
          refreshing: true,
          results: [
            {
              post_id: P1, text: 'A clip\nwith a second line', made_by: { kind: 'program', name: 'cli' },
              accounts: [
                { account_id: YT, network: 'youtube', handle: null, link: 'https://youtu.be/abc', arrived_at: '2026-11-30T06:00:00Z',
                  numbers: { views: 120, likes: 4, comments: 1, saves: null, clicks: null, read_at: '2026-12-01T05:00:00Z' }, numbers_note: null },
                { account_id: X, network: 'x', handle: 'me', link: null, arrived_at: '2026-11-30T06:00:00Z',
                  numbers: null, numbers_note: 'X gives no numbers.' },
              ],
            },
          ],
        });
      }),
    );
    const { ctx, lines } = context();
    expect(await run.results(ctx, { network: 'youtube', account: 'My channel', limit: '5' })).toBe(EXIT.ok);
    expect(query).toBe(`?network=youtube&account_id=${YT}&limit=5`);
    const text = lines.join('\n');
    expect(text).toContain('youtube My channel, arrived Mon 30 Nov, 10:00 (Tbilisi time): 120 views, 4 likes, 1 comment, read Tue 1 Dec, 09:00 (Tbilisi time)  https://youtu.be/abc');
    expect(text).toContain('x @me, arrived Mon 30 Nov, 10:00 (Tbilisi time): X gives no numbers.');
    expect(text).toContain(`${P1}  “A clip with a second line”`);
    expect(text).toContain('ask again in a minute');
  });

  it('refuses a limit over 50 and an unknown network before any call', async () => {
    await expect(run.results(context().ctx, { limit: '51' })).rejects.toThrow(/from 1 to 50/);
    await expect(run.results(context().ctx, { network: 'myspace' })).rejects.toThrow(/not a network here/);
  });

  it('sends --youtube-privacy as a choice of each YouTube account in the post, by network or by group', async () => {
    const bodies: Record<string, unknown>[] = [];
    server.use(
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(list)),
      http.post(`${BASE}/v1/posts`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(saved());
      }),
    );
    const base = { text: 'A clip', draft: true, reference: 'r', 'youtube-privacy': 'unlisted' };
    await run.post(context().ctx, { ...base, network: ['youtube', 'x'] });
    await run.post(context().ctx, { ...base, group: 'video' });
    for (const body of bodies) expect(body.choices).toEqual([{ account_id: YT, youtube: { privacy: 'unlisted' } }]);
  });

  it('refuses --youtube-privacy with no YouTube account in the post, or a word YouTube does not have', async () => {
    server.use(http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(list)));
    const base = { text: 'hi', draft: true };
    await expect(run.post(context().ctx, { ...base, network: 'x', 'youtube-privacy': 'private' })).rejects.toThrow(/needs a YouTube account/);
    await expect(run.post(context().ctx, { ...base, network: 'youtube', 'youtube-privacy': 'friends' })).rejects.toThrow(/not a YouTube privacy/);
  });
});

describe('a post with no plan yet, kept but not posted', () => {
  it('prints Sentworth’s words with the link and the kept post, exits 1, and never says saved or scheduled', async () => {
    const link = `https://sentworth.com/start/plan?post=${P1}`;
    const says =
      'Not posted: this person has no plan yet. Show them this link to start the 7-day free trial; their post is kept and goes out when they press Post it now.';
    server.use(
      http.post(`${BASE}/v1/posts`, () =>
        HttpResponse.json(
          {
            code: 'refused',
            message: `${says} ${link}`,
            details: { problems: [], post_id: P1, next_step: { says, link }, saved_not_sent: true },
          },
          { status: 409 },
        ),
      ),
    );
    const { ctx } = context();
    const error = await run.post(ctx, { text: 'hi', network: 'x', now: true }).then(
      () => null,
      (e: CliError) => e,
    );
    expect(error?.exit).toBe(EXIT.refused);
    expect(error?.message).toBe(`${says} ${link}\nKept as post ${P1}: don’t hand it over again.`);
    expect(error?.message).not.toMatch(/Saved, not sent|scheduled/i);
  });
});
