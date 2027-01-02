import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { readPostFlags } from '../src/args.js';
import { makeClient } from '../src/client.js';
import * as run from '../src/commands.js';
import { EXIT } from '../src/errors.js';
import { printResults, printRules } from '../src/output.js';

const BASE = 'https://sentworth.test';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const ID = '5b1c9d2e-1111-4222-8333-444455556666';
const X = '3f8a2b3c-1111-4222-8333-444455556666';
const PIN = '9a8b7c6d-1111-4222-8333-444455556666';
const YT = '7c2d0e3f-1111-4222-8333-444455556666';
const MEDIA = '11111111-1111-4222-8333-444455556666';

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

const post = {
  id: ID, state: 'draft', word: 'draft', made_by: { kind: 'program', name: 'cli' }, made_with_ai: false,
  created_at: '2027-01-02T08:00:00Z', time: null, time_zone: null, parts: [{ text: 'a bowl', media: [MEDIA] }],
  accounts: [PIN], lines: [], link: null, do_not_hand_over_again: false, note: null, can_change: true, warnings: [], choices: [], own_texts: [],
};
const saved = {
  post, post_ids: [ID], already_made: false, waiting_for_yes: false, saved_as_draft: true, note: null, warnings: [], saved_not_sent: false, next_step: null,
};
const account = (id: string, network: string, name: string) =>
  ({ id, network, name, state: 'connected', waits_for_yes: false, posts_left_today: null, groups: [], usual_times: [] });

// Every body a post or a change was sent with.
function watch() {
  const bodies: Record<string, unknown>[] = [];
  const keep = async ({ request }: { request: Request }) => {
    bodies.push((await request.json()) as Record<string, unknown>);
    return HttpResponse.json(saved);
  };
  server.use(
    http.get(`${BASE}/v1/accounts`, () =>
      HttpResponse.json({
        accounts: [account(X, 'x', '@me'), account(PIN, 'pinterest', 'bowls'), account(YT, 'youtube', 'My channel')],
        groups: [{ name: 'Shop', account_ids: [PIN, X] }], time_zone: 'Asia/Tbilisi', time_now: '2027-01-02T12:00:00+04:00',
        networks_in_review: [], next_step: null, x_posts_left_today: 10, tiktok_posts_left_today: null,
      }),
    ),
    http.get(`${BASE}/v1/posts/${ID}`, () => HttpResponse.json(post)),
    http.post(`${BASE}/v1/posts`, keep),
    http.patch(`${BASE}/v1/posts/${ID}`, keep),
  );
  return bodies;
}

describe('boards', () => {
  it('lists an account’s boards by its name, as words and as JSON', async () => {
    watch();
    const answer = { boards: [{ id: '101', name: 'Ceramics' }, { id: '102', name: 'Glazes' }] };
    server.use(http.get(`${BASE}/v1/accounts/${PIN}/boards`, () => HttpResponse.json(answer)));
    const words = context();
    expect(await run.boards(words.ctx, 'bowls')).toBe(EXIT.ok);
    expect(words.lines).toEqual(['101  Ceramics\n102  Glazes']);
    const json = context(true);
    await run.boards(json.ctx, PIN);
    expect(JSON.parse(json.lines[0] ?? '')).toEqual(answer);
  });

  it('says when there are none, asks for an account, and passes a refusal on as it is', async () => {
    server.use(http.get(`${BASE}/v1/accounts/${PIN}/boards`, () => HttpResponse.json({ boards: [] })));
    const { ctx, lines } = context();
    await run.boards(ctx, PIN);
    expect(lines).toEqual(['No boards on this account. Make one on Pinterest first.']);
    await expect(run.boards(ctx, undefined)).rejects.toMatchObject({ exit: EXIT.usage });
    const message = 'This is not a Pinterest account.';
    server.use(http.get(`${BASE}/v1/accounts/${X}/boards`, () => HttpResponse.json({ code: 'refused', message }, { status: 409 })));
    await expect(run.boards(ctx, X)).rejects.toMatchObject({ message, exit: EXIT.refused });
  });
});

describe('a pin’s board, title and link', () => {
  const base = { text: 'a bowl', picture: MEDIA, draft: true, reference: 'r' };
  const pin = { 'pinterest-board': '101', 'pinterest-title': 'Blue bowl', 'pinterest-link': 'https://example.com/bowl' };

  it('go as a choice of each Pinterest account in the post, by name, network or group', async () => {
    const bodies = watch();
    await run.post(context().ctx, { ...base, ...pin, account: ['bowls', '@me'] });
    await run.post(context().ctx, { ...base, ...pin, network: ['pinterest', 'x'] });
    await run.post(context().ctx, { ...base, ...pin, group: 'shop' });
    expect(bodies).toHaveLength(3);
    for (const body of bodies)
      expect(body.choices).toEqual([{ account_id: PIN, pinterest: { board: '101', title: 'Blue bowl', link: 'https://example.com/bowl' } }]);
  });

  it('leave no choice when none is given, so the default board and the first line are used', async () => {
    const bodies = watch();
    await run.post(context().ctx, { ...base, network: 'Pinterest' });
    expect(bodies[0]).not.toHaveProperty('choices');
  });

  it('go beside YouTube’s own choice', async () => {
    const bodies = watch();
    await run.post(context().ctx, { ...base, 'pinterest-board': '101', 'youtube-privacy': 'unlisted', network: ['pinterest', 'youtube'] });
    expect(bodies[0]?.choices).toEqual([
      { account_id: YT, youtube: { privacy: 'unlisted' } },
      { account_id: PIN, pinterest: { board: '101' } },
    ]);
  });

  it('are refused with exit 2 when no Pinterest account is in the post', async () => {
    const bodies = watch();
    await expect(run.post(context().ctx, { ...base, 'pinterest-board': '101', network: 'x' })).rejects.toMatchObject({
      message: 'The --pinterest flags need a Pinterest account in the post.', exit: EXIT.usage,
    });
    expect(bodies).toEqual([]);
  });

  it('change alone on update, and "" takes the title or the link away', async () => {
    const bodies = watch();
    await run.update(context().ctx, ID, { 'pinterest-board': '102' });
    await run.update(context().ctx, ID, { 'pinterest-title': '', 'pinterest-link': '' });
    expect(bodies).toEqual([
      { choices: [{ account_id: PIN, pinterest: { board: '102' } }] },
      { choices: [{ account_id: PIN, pinterest: { title: '', link: '' } }] },
    ]);
  });
});

describe('Pinterest in the rules and the results', () => {
  it('is a network here, with its link limit named', () => {
    expect(readPostFlags({ text: 'a', network: 'Pinterest', draft: true }).networks).toEqual(['pinterest']);
    const pinterest = { network: 'pinterest', name: 'Pinterest', replies: 'none' };
    for (const figures of [{ rules: {}, limits: { link_max_characters: 2048 } }, { rules: { linkLimit: 2048 } }]) {
      const text = printRules({ networks: [{ ...pinterest, ...figures }] } as never);
      expect(text).toContain('Most characters in the link: 2048');
      expect(text).toContain('Later parts: not supported (one part only).');
    }
  });

  it('prints a pin’s views, saves and link clicks', () => {
    const numbers = { views: 90, likes: null, comments: null, saves: 7, clicks: 1, read_at: '2027-01-02T05:00:00Z' };
    const text = printResults({
      refreshing: false,
      results: [{ post_id: ID, text: 'a bowl', accounts: [{ account_id: PIN, network: 'pinterest', handle: 'bowls', link: null, arrived_at: '2027-01-01T06:00:00Z', numbers, numbers_note: null }] }],
    } as never);
    expect(text).toContain('90 views, 7 saves, 1 link click, read');
  });
});
