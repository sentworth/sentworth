import { writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { readUpdateFlags, timeChoice } from '../src/args.js';
import { makeClient } from '../src/client.js';
import * as run from '../src/commands.js';
import { CliError, EXIT } from '../src/errors.js';
import { printRules } from '../src/output.js';

const BASE = 'https://sentworth.test';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const ID = '5b1c9d2e-1111-4222-8333-444455556666';
const A1 = '3f8a2b3c-1111-4222-8333-444455556666';
const A2 = '9a8b7c6d-1111-4222-8333-444455556666';
const M1 = '11111111-1111-4222-8333-444455556666';
const M2 = '22222222-1111-4222-8333-444455556666';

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

const caught = async (work: () => Promise<unknown>) => {
  try {
    await work();
  } catch (error) {
    return error as CliError;
  }
  return undefined;
};

const post = (over: object = {}) => ({
  id: ID, state: 'active', word: 'scheduled', made_by: { kind: 'program', name: 'cli' }, made_with_ai: false,
  created_at: '2027-03-01T08:00:00Z', time: null, time_zone: null,
  parts: [{ text: 'old words', media: [M1], media_alt_text: ['a cat'] }], accounts: [A1], lines: [], link: null,
  do_not_hand_over_again: false, note: null, can_change: true, warnings: [], choices: [], own_texts: [], ...over,
});
const saved = (over: object = {}) => ({
  post: post(), post_ids: [ID], already_made: false, waiting_for_yes: false, saved_as_draft: false, note: null, warnings: [], saved_not_sent: false, next_step: null, ...over,
});
const accountsAnswer = (over: object = {}) => ({
  accounts: [
    { id: A1, network: 'x', name: '@sentworth', kind: 'profile', state: 'connected', groups: ['Team'], usual_times: [], posts_left_today: null, daily_limit: null, waits_for_yes: false },
    { id: A2, network: 'youtube', name: 'Sentworth channel', kind: 'channel', state: 'connected', groups: [], usual_times: [], posts_left_today: null, daily_limit: null, waits_for_yes: false },
  ],
  groups: [{ name: 'Team', account_ids: [A1] }, { name: 'Empty', account_ids: [] }],
  time_zone: 'Asia/Tbilisi', time_now: '2027-03-01T08:00:00Z', x_posts_left_today: 10, tiktok_posts_left_today: null,
  ...over,
});

// What the PATCH was sent, and what the post read first returned.
function watch(existing: object = post()) {
  const seen: { patch?: Record<string, unknown>; gets: number } = { gets: 0 };
  server.use(
    http.get(`${BASE}/v1/posts/${ID}`, () => {
      seen.gets += 1;
      return HttpResponse.json(existing);
    }),
    http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
    http.patch(`${BASE}/v1/posts/${ID}`, async ({ request }) => {
      seen.patch = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(saved());
    }),
  );
  return seen;
}

describe('update: change a post through PATCH /v1/posts/{id}', () => {
  it('sends only the time and no words when only the time changes, without reading the post', async () => {
    const seen = watch();
    const { ctx, lines } = context();
    const code = await run.update(ctx, ID, { at: '2027-04-01T10:00' });
    expect(code).toBe(EXIT.ok);
    expect(seen.patch).toEqual({ time: '2027-04-01T10:00' });
    expect(seen.gets).toBe(0);
    expect(lines[0]).toMatch(/^Changed\./);
  });

  it('changes the words and hands the pictures it has back, so they are not lost', async () => {
    const seen = watch();
    await run.update(context().ctx, ID, { text: 'new words' });
    expect(seen.patch).toEqual({ text: 'new words', media: [M1] });
  });

  it('changes the pictures and hands the words it has back, so they are not lost', async () => {
    const seen = watch();
    await run.update(context().ctx, ID, { picture: M2, alt: 'a dog' });
    expect(seen.patch).toEqual({ text: 'old words', media: [{ media_id: M2, alt_text: 'a dog' }] });
  });

  it('takes a description away with --alt "" and leaves the others alone', async () => {
    const seen = watch();
    await run.update(context().ctx, ID, { text: 'x', picture: [M2, M1], alt: ['', 'new'] });
    expect(seen.patch).toEqual({ text: 'x', media: [{ media_id: M2, alt_text: '' }, { media_id: M1, alt_text: 'new' }] });
  });

  it('changes a thread part by part and keeps each part’s files', async () => {
    const seen = watch(post({ parts: [{ text: 'a', media: [M1], media_alt_text: [''] }, { text: 'b', media: [M2], media_alt_text: [''] }] }));
    await run.update(context().ctx, ID, { part: ['one', 'two'] });
    expect(seen.patch).toEqual({ parts: [{ text: 'one', media: [M1] }, { text: 'two', media: [M2] }] });
  });

  it('sends where it goes, the signature, the AI mark and a time choice, and never a reference', async () => {
    const seen = watch();
    await run.update(context().ctx, ID, { account: [A1], 'no-signature': true, 'made-with-ai': true, now: true });
    expect(seen.patch).toEqual({ account_ids: [A1], leave_signatures_off: true, made_with_ai: true, now: true });
  });

  it('turns a name into an id, and refuses a group nobody is in with exit 2 before the change', async () => {
    const seen = watch();
    await run.update(context().ctx, ID, { account: '@sentworth' });
    expect(seen.patch).toEqual({ account_ids: [A1] });
    seen.patch = undefined;
    const error = await caught(() => run.update(context().ctx, ID, { group: 'Empty' }));
    expect(error?.exit).toBe(EXIT.usage);
    expect(error?.message).toBe('There is no group "Empty" with connected accounts. Your groups: Team.');
    expect(seen.patch).toBeUndefined();
  });

  it('sets YouTube privacy on the post’s own accounts when none are named', async () => {
    const seen = watch(post({ accounts: [A2] }));
    await run.update(context().ctx, ID, { 'youtube-privacy': 'unlisted' });
    expect(seen.patch).toEqual({ choices: [{ account_id: A2, youtube: { privacy: 'unlisted' } }] });
  });

  it('refuses with exit 2, before any call, when nothing changes, the id is wrong or a flag is wrong', async () => {
    const seen = watch();
    const none = await caught(() => run.update(context().ctx, ID, {}));
    expect(none?.exit).toBe(EXIT.usage);
    expect(none?.message).toMatch(/^Say what to change/);
    expect((await caught(() => run.update(context().ctx, 'nope', { now: true })))?.exit).toBe(EXIT.usage);
    expect((await caught(() => run.update(context().ctx, undefined, { now: true })))?.exit).toBe(EXIT.usage);
    expect((await caught(() => run.update(context().ctx, ID, { now: true, draft: true })))?.message).toMatch(/Give only one of/);
    expect(() => timeChoice({})).toThrow('Say when it goes: give exactly one of --at <time>, --next-usual-time, --now or --draft. Nothing was saved.');
    expect((await caught(() => run.update(context().ctx, ID, { 'time-zone': 'Asia/Tbilisi', text: 'x' })))?.message).toBe('--time-zone only goes with --at. Nothing was changed.');
    expect((await caught(() => run.update(context().ctx, ID, { text: 'x', part: 'y' })))?.exit).toBe(EXIT.usage);
    expect(seen.patch).toBeUndefined();
    expect(seen.gets).toBe(0);
  });

  it('prints a refusal’s reasons and exits 1, like post', async () => {
    server.use(
      http.patch(`${BASE}/v1/posts/${ID}`, () =>
        HttpResponse.json(
          { code: 'refused', message: 'x would refuse this post.', details: { problems: [{ level: 'block', message: 'x, @sentworth: Part 2 is 501 of 280. Shorten it.' }] } },
          { status: 409 },
        ),
      ),
    );
    const error = await caught(() => run.update(context().ctx, ID, { now: true }));
    expect(error?.exit).toBe(EXIT.refused);
    expect(error?.message).toContain('Part 2 is 501 of 280. Shorten it.');
  });

  it('exits 6 when the changed post is Sent, not confirmed, and prints the answer as JSON when asked', async () => {
    server.use(http.patch(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(saved({ post: post({ word: 'not_confirmed', do_not_hand_over_again: true }) }))));
    expect(await run.update(context().ctx, ID, { now: true })).toBe(EXIT.notConfirmed);
    const { ctx, lines } = context(true);
    await run.update(ctx, ID, { now: true });
    expect(JSON.parse(lines[0]!)).toMatchObject({ post: { id: ID } });
  });

  it('uploads a file path before it changes the pictures', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sw-'));
    const file = join(dir, 'a.png');
    await writeFile(file, '');
    const error = await caught(() => run.update(context().ctx, ID, { picture: file }));
    expect(error?.exit).toBe(EXIT.usage);
    expect(error?.message).toContain('a.png is empty');
  });

  it('reads a change with none of the time flags and keeps the four-way rule when one is given', () => {
    expect(timeChoice({}, true)).toEqual({});
    expect(timeChoice({ now: true }, true)).toEqual({ now: true });
    expect(readUpdateFlags({ draft: true }).time).toEqual({ draft: true });
  });
});

describe('--no-signature on post', () => {
  it('sends leave_signatures_off only when asked', async () => {
    const bodies: Record<string, unknown>[] = [];
    server.use(http.post(`${BASE}/v1/posts`, async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json(saved());
    }));
    await run.post(context().ctx, { text: 'hi', network: 'x', draft: true, reference: 'r' });
    await run.post(context().ctx, { text: 'hi', network: 'x', draft: true, reference: 'r', 'no-signature': true });
    expect(bodies[0]).not.toHaveProperty('leave_signatures_off');
    expect(bodies[1]).toHaveProperty('leave_signatures_off', true);
  });

  it('says --no-signature where Sentworth names its own field', async () => {
    server.use(http.post(`${BASE}/v1/posts`, () => HttpResponse.json(
      { code: 'refused', message: 'x would refuse this post.', details: { problems: [{ level: 'block', message: 'x, @a: 301 of 280, 20 of them the person’s signature. To drop the signature, set leave_signatures_off.' }] } },
      { status: 409 },
    )));
    const error = await caught(() => run.post(context().ctx, { text: 'hi', network: 'x', now: true }));
    expect(error?.message).toContain('301 of 280, 20 of them the person’s signature. To drop the signature, use --no-signature.');
    expect(JSON.stringify(error?.body)).toContain('set leave_signatures_off');
  });
});

describe('an unknown --group is a wrong argument, like an unknown --account', () => {
  it('exits 2 with Sentworth’s words, and sends nothing', async () => {
    let posted = false;
    server.use(
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
      http.post(`${BASE}/v1/posts`, () => { posted = true; return HttpResponse.json(saved()); }),
    );
    for (const group of ['Nobody', 'Empty']) {
      const error = await caught(() => run.post(context().ctx, { text: 'hi', group, draft: true }));
      expect(error?.exit).toBe(EXIT.usage);
      expect(error?.message).toBe(`There is no group "${group}" with connected accounts. Your groups: Team.`);
    }
    const account = await caught(() => run.post(context().ctx, { text: 'hi', account: 'nobody', draft: true }));
    expect(account?.exit).toBe(EXIT.usage);
    expect(posted).toBe(false);
  });

  it('still posts to a group that has a connected account, in any case', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
      http.post(`${BASE}/v1/posts`, async ({ request }) => { body = (await request.json()) as Record<string, unknown>; return HttpResponse.json(saved()); }),
    );
    await run.post(context().ctx, { text: 'hi', group: 'team', draft: true, reference: 'g' });
    expect(body.group).toBe('team');
  });
});

describe('a post that is not there', () => {
  const gone = { code: 'not_found', message: 'This post is not here.', details: {} };

  it('is said plainly with exit 2 on get, update and cancel', async () => {
    server.use(
      http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(gone, { status: 404 })),
      http.patch(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(gone, { status: 404 })),
      http.delete(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(gone, { status: 404 })),
    );
    for (const work of [
      () => run.get(context().ctx, ID),
      () => run.update(context().ctx, ID, { now: true }),
      () => run.update(context().ctx, ID, { text: 'x' }),
      () => run.cancel(context().ctx, ID),
    ]) {
      const error = await caught(work);
      expect(error?.message).toBe('This post is not here.');
      expect(error?.exit).toBe(EXIT.usage);
      expect(error?.body).toEqual(gone);
    }
  });
});

describe('listing cancelled posts', () => {
  it('asks for will_not_go_out, which also lists cancelled posts', async () => {
    let states: string[] = [];
    server.use(http.get(`${BASE}/v1/posts`, ({ request }) => {
      states = new URL(request.url).searchParams.getAll('state');
      return HttpResponse.json({ posts: [], total: 0, next_offset: null });
    }));
    await run.list(context().ctx, { state: 'will_not_go_out' });
    expect(states).toEqual(['will_not_go_out']);
  });
});

describe('rules with the plain-named fields', () => {
  const network = {
    network: 'tiktok', name: 'TikTok', replies: 'none', part_gap_ms: null, daily_posts: 5, account_gap_ms: 3000,
    gap_between_parts_seconds: null, posts_per_day: 5, gap_between_accounts_seconds: 3,
    rules: { limit: 2200, gapMs: 3000, dailyPosts: 5 },
    limits: { text_max_characters: 2200, picture_max_bytes: 5242880, video_shortest_seconds: 3, text_max_bytes: 100, posts_per_day: 5, gap_between_accounts_seconds: 3, reel: { video_longest_seconds: 900 } },
  };

  it('prints limits under plain labels, with units, and says each figure once', () => {
    const text = printRules({ networks: [network] } as never);
    expect(text).toContain('Posts per account in 24 hours: 5.');
    expect(text).toContain('Gap between this network\'s accounts: 3 seconds.');
    expect(text).toContain('Most characters: 2200');
    expect(text).toContain('Biggest picture: 5 MB');
    expect(text).toContain('Shortest video: 3 seconds');
    expect(text).toContain('Most bytes of text: 100 bytes');
    expect(text).toContain('Reel:');
    expect(text).toContain('Longest video: 15 minutes');
    expect(text.match(/Posts per account/g)).toHaveLength(1);
    expect(text.match(/accounts/g)).toHaveLength(1);
    expect(text).not.toMatch(/_seconds|_bytes|text_max/);
  });

  it('names the gap between one account’s posts and says whole days in days', () => {
    const text = printRules({ networks: [
      { ...network, network: 'linkedin', name: 'LinkedIn', limits: { text_max_characters: 3000, gap_between_posts_seconds: 3600, same_text_wait_seconds: 604800 } },
    ] } as never);
    expect(text).toContain('Gap between posts on one account: 1 hour');
    expect(text).toContain('Wait before the same text again: 7 days');
  });

  it('says a note beside the daily figure and a Telegram channel’s own gap', () => {
    const text = printRules({ networks: [
      { ...network, network: 'instagram', name: 'Instagram', replies: 'first_comment', posts_per_day_note: 'Instagram sets it per account.', gap_between_accounts_seconds: null, account_gap_ms: null, limits: { text_max_characters: 2200, posts_per_day: 100 } },
      { ...network, network: 'telegram', name: 'Telegram', limits: { text_max_characters: 4096, gap_between_messages_seconds: 3 }, gap_between_accounts_seconds: null, account_gap_ms: null },
    ] } as never);
    expect(text).toContain('Posts per account in 24 hours: 5. Instagram sets it per account.');
    expect(text).toContain('Gap between messages in a channel: 3 seconds.');
    expect(text).toContain('the second part is a second message in the channel');
  });

  it('says what happens to a late TikTok video', () => {
    const late_note = 'A late TikTok video is not lost.';
    expect(printRules({ networks: [{ ...network, late_note }] } as never)).toContain(`  ${late_note}`);
    expect(printRules({ networks: [network] } as never)).not.toContain('late');
  });

  it('falls back to the old fields when an answer has no limits', () => {
    const text = printRules({ networks: [{ ...network, limits: undefined, posts_per_day: undefined, gap_between_accounts_seconds: undefined }] } as never);
    expect(text).toContain('Most characters: 2200');
    expect(text).toContain('Gap between this network\'s accounts: 3 seconds.');
  });
});

describe('exit 6: Sent, not confirmed', () => {
  const line = { account_id: A1, network: 'x', handle: 'sentworth', part: 0, state: 'not_confirmed', words: 'hi', reason: null, link: null, due_at: null, ended_at: null, try_number: 1, numbers: null, numbers_note: null };

  it('post exits 6 when the answer says do not hand over again, or a line ended not_confirmed', async () => {
    for (const over of [{ do_not_hand_over_again: true }, { lines: [line] }]) {
      server.use(http.post(`${BASE}/v1/posts`, () => HttpResponse.json(saved({ post: post({ word: 'not_confirmed', ...over }) }))));
      const { ctx, lines } = context();
      expect(await run.post(ctx, { text: 'hi', network: 'x', now: true, reference: 'n' })).toBe(EXIT.notConfirmed);
      expect(lines.join('\n')).toContain('Reference: n.');
    }
  });

  it('MM-8: a protected line retains its warning and exits 0, not 6', async () => {
    const waits = { ...line, network: 'youtube', state: 'scheduled', reason: 'waiting', due_at: '2027-03-21T08:00:00.000Z' };
    server.use(http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(post({ word: 'scheduled', do_not_hand_over_again: true, lines: [waits] }))));
    const { ctx, lines } = context();
    expect(await run.get(ctx, ID)).toBe(EXIT.ok);
    expect(lines.join('\n')).toContain('Check each destination in Sentworth. Don’t hand it over again.');
    expect(lines.join('\n')).not.toContain('Sent, not confirmed');
  });

  it('a TikTok video that waits for TikTok exits 0, and --json keeps its fields', async () => {
    const waits = { ...line, network: 'tiktok', state: 'scheduled', waiting_for: 'tiktok', goes_out_by: '2027-03-23T08:00:00.000Z' };
    const answer = post({ do_not_hand_over_again: true, lines: [waits] });
    server.use(
      http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(answer)),
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
    );
    const { ctx, lines } = context();
    expect(await run.get(ctx, ID)).toBe(EXIT.ok);
    expect(lines.join('\n')).toMatch(/goes out by itself, at the latest Tue 23 Mar( 2027)?, 12:00 \(Tbilisi time\)/);
    const json = context(true);
    expect(await run.get(json.ctx, ID)).toBe(EXIT.ok);
    expect(JSON.parse(json.lines[0] ?? '')).toEqual(answer);
  });

  it('get exits 6 when only a line ended not_confirmed, and 0 for a post that arrived', async () => {
    server.use(http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(post({ lines: [line] }))));
    expect(await run.get(context().ctx, ID)).toBe(EXIT.notConfirmed);
    server.use(http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(post({ lines: [{ ...line, state: 'arrived' }] }))));
    expect(await run.get(context().ctx, ID)).toBe(EXIT.ok);
  });
});

describe('--first-comment, a second cancel and an unknown group', () => {
  const rules = (replies: string) => ({ networks: [{ replies }] });

  it('hands the comment in as the second part where a second part is a first comment', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
      http.get(`${BASE}/v1/networks/instagram/rules`, () => HttpResponse.json(rules('first_comment'))),
      http.post(`${BASE}/v1/posts`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(saved());
      }),
    );
    const code = await run.post(context().ctx, {
      text: 'The post', 'first-comment': 'Link in bio', network: 'instagram', draft: true,
    });
    expect(code).toBe(EXIT.ok);
    expect(body?.parts).toEqual([{ text: 'The post' }, { text: 'Link in bio' }]);
  });

  it('refuses the comment, before anything is sent, where a second part would be a thread', async () => {
    server.use(
      http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())),
      http.get(`${BASE}/v1/networks/x/rules`, () => HttpResponse.json(rules('thread'))),
    );
    const error = await caught(() =>
      run.post(context().ctx, { text: 'The post', 'first-comment': 'More', account: A1, draft: true }),
    );
    expect(error?.exit).toBe(EXIT.usage);
    expect(error?.message).toMatch(/--first-comment only works where a second part is a first comment, which x is not/);
  });

  it('refuses the comment beside --part, and an empty one', async () => {
    const both = await caught(() =>
      run.post(context().ctx, { part: ['One', 'Two'], 'first-comment': 'More', network: 'instagram', draft: true }),
    );
    expect(both?.exit).toBe(EXIT.usage);
    const empty = await caught(() =>
      run.post(context().ctx, { text: 'The post', 'first-comment': ' ', network: 'instagram', draft: true }),
    );
    expect(empty?.message).toBe('--first-comment can’t be empty.');
  });

  it('treats a post that was already cancelled as done', async () => {
    server.use(
      http.delete(`${BASE}/v1/posts/${ID}`, () =>
        HttpResponse.json({ done: true, already_cancelled: true }),
      ),
    );
    const { ctx, lines } = context();
    expect(await run.cancel(ctx, ID)).toBe(EXIT.ok);
    expect(lines[0]).toBe(`Post ${ID} was already cancelled.`);
    const json = context(true);
    expect(await run.cancel(json.ctx, ID)).toBe(EXIT.ok);
    expect(JSON.parse(json.lines[0] ?? '')).toEqual({ done: true, already_cancelled: true });
  });

  it('says when only the waiting TikTok video was cancelled, not the post, also the second time', async () => {
    const says = 'the TikTok video for @kiln.clips no longer goes out. The post’s other accounts stay as they are.';
    for (const answer of [
      { done: true, only_waiting_videos: true, says: `Cancelled: ${says}` },
      { done: true, already_cancelled: true, only_waiting_videos: true, says: `Already cancelled: ${says}` },
    ]) {
      server.use(http.delete(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(answer)));
      const { ctx, lines } = context();
      expect(await run.cancel(ctx, ID)).toBe(EXIT.ok);
      expect(lines[0]).toBe(`Post ${ID} stays, without the TikTok videos that still waited. ${answer.says}`);
      const json = context(true);
      await run.cancel(json.ctx, ID);
      expect(JSON.parse(json.lines[0] ?? '')).toEqual(answer);
    }
  });

  it('names the person’s groups when the group asked for is not one of them', async () => {
    server.use(http.get(`${BASE}/v1/accounts`, () => HttpResponse.json(accountsAnswer())));
    const error = await caught(() => run.post(context().ctx, { text: 'x', group: 'Nope', draft: true }));
    expect(error?.exit).toBe(EXIT.usage);
    expect(error?.message).toBe('There is no group "Nope" with connected accounts. Your groups: Team.');
  });
});
