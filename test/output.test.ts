import { describe, expect, it } from 'vitest';

import { NOT_CONFIRMED, printAccounts, printChanged, printList, printPost, printSaved, type Accounts, type Post, type Saved } from '../src/output.js';

const post = (over: Partial<Post> = {}): Post => ({
  id: 'p1',
  state: 'active',
  word: 'scheduled',
  arrived_as: null,
  made_by: { kind: 'program', name: 'sentworth cli' },
  cancelled_by: null,
  made_with_ai: false,
  created_at: '2026-11-13T08:00:00Z',
  time: '2026-11-20T09:30:00+04:00',
  time_zone: 'Asia/Tbilisi',
  parts: [{ text: 'one', media: [], media_alt_text: [] }, { text: 'two', media: [], media_alt_text: [] }],
  accounts: ['a1'],
  lines: [
    { account_id: 'a1', network: 'x', handle: 'me', part: 0, state: 'scheduled', arrived_as: null, words: 'one', reason: null, link: null, due_at: null, ended_at: null, try_number: 0, numbers: null, numbers_note: null },
  ],
  link: null,
  do_not_hand_over_again: false,
  note: null,
  can_change: true,
  warnings: [],
  choices: [],
  own_texts: [],
  ...over,
});

const saved = (over: Partial<Saved> = {}): Saved => ({
  post: post(),
  post_ids: ['p1'],
  already_made: false,
  waiting_for_yes: false,
  saved_as_draft: false,
  note: null,
  warnings: [],
  ...over,
});

describe('plain words', () => {
  it('says where a post arrived when it is not live for everyone', () => {
    const line = post().lines[0]!;
    const text = printPost(
      post({
        word: 'arrived',
        lines: [
          { ...line, network: 'tiktok', state: 'arrived', arrived_as: 'in_inbox' },
          { ...line, network: 'tiktok', state: 'arrived', arrived_as: 'only_you' },
          { ...line, state: 'arrived', arrived_as: 'live' },
        ],
      }),
    );
    expect(text).toContain('Arrived, in the account’s inbox on the network');
    expect(text).toContain('Arrived, only the account’s owner can see it');
    expect(text.split('\n').at(-1)).toMatch(/Arrived$/);
  });

  it('prints each warning once after a hand-in and a change', () => {
    const one = 'The link is removed on X.';
    const text = printSaved(saved({ post: post({ warnings: [one] }), warnings: [one, 'Second.'] }), 'r', false);
    expect(text.match(/Warning: The link is removed on X\./g)).toHaveLength(1);
    expect(text).toContain('Warning: Second.');
    expect(printChanged(saved({ warnings: ['Only here.'] }))).toContain('Warning: Only here.');
  });

  it('says what was handed in and prints the reference for a retry', () => {
    const text = printSaved(saved(), 'cli-1', true);
    expect(text).toContain('Handed in.');
    expect(text).toContain('Part 2: two');
    expect(text).toContain('--reference cli-1');
  });

  it('says when it waits for a yes and when the reference was already used', () => {
    expect(printSaved(saved({ waiting_for_yes: true }), 'r', false)).toContain('waits for your yes');
    expect(printSaved(saved({ already_made: true }), 'r', false)).toContain('Already handed in');
  });

  it('prints "Sent, not confirmed" with "don’t hand it over again"', () => {
    const text = printPost(
      post({
        word: 'not_confirmed',
        do_not_hand_over_again: true,
        lines: [{ ...post().lines[0]!, state: 'not_confirmed' }],
      }),
    );
    expect(text).toContain(NOT_CONFIRMED);
    expect(text).toContain('Sent, not confirmed');
    expect(text).toContain('Don’t hand it over again');
  });

  it('says "Goes out" while a post waits and "Was set for" once it has ended', () => {
    expect(printPost(post({ word: 'scheduled', time: '2026-11-21T06:00:00Z', time_zone: 'Asia/Tbilisi' }))).toContain('Goes out Sat 21 Nov');
    expect(printPost(post({ word: 'arrived', time: '2026-11-21T06:00:00Z', time_zone: 'Asia/Tbilisi' }))).toContain('Was set for Sat 21 Nov');
  });

  it('says who cancelled a post and when', () => {
    const at = '2026-12-07T15:02:41Z';
    const cancelled = (by: Post['cancelled_by']) => printPost(post({ state: 'cancelled', word: 'will_not_go_out', cancelled_by: by }));
    expect(cancelled({ kind: 'person', name: null, at })).toContain('Cancelled by the person on Mon 7 Dec');
    expect(cancelled({ kind: 'assistant', name: 'Claude', at })).toContain('Cancelled by the assistant Claude on');
    expect(cancelled({ kind: 'program', name: 'n8n', at })).toContain('Cancelled by a program (key: n8n) on');
    expect(printPost(post())).not.toContain('Cancelled by');
  });

  it('prints a line’s views, likes and comments with when they were read, or the note where there are none', () => {
    const line = post().lines[0]!;
    const text = printPost(
      post({
        word: 'arrived',
        lines: [
          { ...line, network: 'youtube', state: 'arrived', numbers: { views: 1, likes: null, comments: 2, read_at: '2026-11-21T06:00:00Z' } },
          { ...line, state: 'arrived', numbers_note: 'X gives no numbers.' },
        ],
      }),
    );
    expect(text).toContain('    1 view, 2 comments, read Sat 21 Nov, 10:00 (Tbilisi time)');
    expect(text).toContain('    X gives no numbers.');
  });

  it('lists posts and marks one not confirmed', () => {
    const text = printList({
      total: 2,
      next_offset: null,
      posts: [
        { id: 'p1', state: 'active', word: 'arrived', made_by: { kind: 'person', name: null }, made_with_ai: false, time: null, text: 'hi', parts: 1, accounts: [], do_not_hand_over_again: false },
        { id: 'p2', state: 'active', word: 'not_confirmed', made_by: { kind: 'person', name: null }, made_with_ai: false, time: null, text: 'yo', parts: 1, accounts: [], do_not_hand_over_again: true },
      ],
    });
    expect(text).toContain('p2');
    expect(text).toContain('don’t hand it over again');
  });
});

describe('accounts', () => {
  const accounts = (over: Partial<Accounts> = {}): Accounts => ({
    accounts: [],
    groups: [],
    time_zone: 'Asia/Tbilisi',
    time_now: '2026-12-09T18:00:00+04:00',
    networks_in_review: [],
    next_step: null,
    x_posts_left_today: 10,
    tiktok_posts_left_today: null,
    ...over,
  });

  it('gives the first step and its link when nothing is connected', () => {
    const out = printAccounts(accounts({ next_step: { says: 'Start your free trial, then connect an account.', link: 'https://sentworth.com/start/plan' } }));
    expect(out).toContain('No accounts connected. Start your free trial, then connect an account. https://sentworth.com/start/plan');
  });

  it('names a network in review with its note', () => {
    const out = printAccounts(accounts({ networks_in_review: [{ network: 'instagram', note: 'Instagram is in review, expected by 23 Dec.' }] }));
    expect(out).toContain("instagram can't be connected yet: Instagram is in review, expected by 23 Dec.");
  });
});
