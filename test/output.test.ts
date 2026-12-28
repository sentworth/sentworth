import { describe, expect, it } from 'vitest';

import { NOT_CONFIRMED, printAccounts, printChanged, printList, printPost, printSaved, SAVED_NOT_SENT, type Accounts, type Post, type Saved } from '../src/output.js';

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
    { account_id: 'a1', network: 'x', handle: 'me', part: 0, state: 'scheduled', arrived_as: null, words: 'one', reason: null, link: null, due_at: null, ended_at: null, try_number: 0, numbers: null, numbers_note: null, says: '' },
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
  saved_not_sent: false,
  next_step: null,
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

  it('says "Saved, not sent" with the words and the link, and never that it goes out', () => {
    const says = 'Saved, not sent. Show the person this link: they start the free week, connect an account, and press Post it now.';
    const link = 'https://sentworth.com/start/plan?post=p1';
    const kept = saved({
      post: post({ state: 'draft', word: 'draft', lines: [] }),
      saved_as_draft: true,
      note: says,
      saved_not_sent: true,
      next_step: { says, link },
    });
    const text = printSaved(kept, 'r', false);
    expect(text.split('\n')[0]).toBe(SAVED_NOT_SENT);
    expect(text).toContain('Post p1: Saved, not sent.');
    expect(text).toContain(`${says}\n${link}`);
    expect(text.match(/Show the person this link/g)).toHaveLength(1);
    expect(text).not.toMatch(/Scheduled|Goes out|Saved as a draft|Handed in/);

    const changed = printChanged(kept);
    expect(changed).toContain(`Changed. ${SAVED_NOT_SENT}`);
    expect(changed).toContain(link);
    expect(changed).not.toMatch(/Scheduled|Goes out/);

    const again = printSaved({ ...kept, already_made: true }, 'r', false);
    expect(again).toContain('Already handed in');
    expect(again).toContain(link);
  });

  it('says the kept post’s words and link once when the post’s note carries them too', () => {
    const says = 'Nothing is connected yet. Show the person this link: they start the free trial, then connect an account.';
    const link = 'https://sentworth.com/start/plan?post=p1';
    const keptPost = post({ state: 'draft', word: 'draft', time: null, lines: [], note: `${says} ${link}`, saved_not_sent: true, wanted_networks: ['instagram', 'x'], next_step: { says, link } });
    const kept = saved({ post: keptPost, saved_as_draft: true, saved_not_sent: true, next_step: { says, link } });
    for (const text of [printSaved(kept, 'r', false), printChanged(kept), printPost(keptPost)]) {
      expect(text.split(link)).toHaveLength(2);
      expect(text.split(says)).toHaveLength(2);
      expect(text).toContain('Networks it asked for: instagram, x.');
    }
    expect(printPost(keptPost)).toContain('Post p1: Saved, not sent.');
    expect(printPost(keptPost)).not.toMatch(/Draft|No time set/);
  });

  it('prints the post’s note when a kept post has no next_step of its own', () => {
    const note = 'Saved, not sent. https://sentworth.com/start/plan?post=p1';
    const text = printPost(post({ lines: [], note, saved_not_sent: true }));
    expect(text).toContain(note);
    const answer = printSaved(saved({ post: post({ lines: [], note }), saved_not_sent: true, next_step: { says: 'Saved, not sent.', link: 'https://sentworth.com/start/plan?post=p1' } }), 'r', false);
    expect(answer.split('https://sentworth.com/start/plan?post=p1')).toHaveLength(2);
  });

  it('prints every warning in Sentworth’s own words', () => {
    const warnings = [
      'The time was not kept: a saved post has no time, and goes out when the person presses Post it now.',
      'Not sent to Instagram: no account is connected there.',
      'Instagram would refuse this at Post it now: a post there needs a picture or a video.',
      '@me on X needs reconnecting before Post it now: the person reconnects it in Accounts.',
    ];
    const text = printSaved(saved({ post: post({ warnings }), warnings, saved_not_sent: true }), 'r', false);
    for (const one of warnings) expect(text.split(`Warning: ${one}`)).toHaveLength(2);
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
          { ...line, network: 'youtube', state: 'arrived', numbers: { views: 1, likes: null, comments: 2, saves: null, clicks: null, read_at: '2026-11-21T06:00:00Z' } },
          { ...line, state: 'arrived', numbers_note: 'X gives no numbers.' },
        ],
      }),
    );
    expect(text).toContain('    1 view, 2 comments, read Sat 21 Nov, 10:00 (Tbilisi time)');
    expect(text).toContain('    X gives no numbers.');
  });

  it('adds saves and link clicks where the network counts them', () => {
    const line = post().lines[0]!;
    const text = printPost(
      post({
        word: 'arrived',
        lines: [
          {
            ...line,
            state: 'arrived',
            numbers: { views: 10, likes: null, comments: null, saves: 1, clicks: 3, read_at: '2026-11-21T06:00:00Z' },
          },
        ],
      }),
    );
    expect(text).toContain('    10 views, 1 save, 3 link clicks, read Sat 21 Nov, 10:00 (Tbilisi time)');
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

  it('MM-8: lists a protected post without promising publication', () => {
    const text = printList({
      total: 1,
      next_offset: null,
      posts: [{ id: 'p4', state: 'active', word: 'scheduled', made_by: { kind: 'person', name: null }, made_with_ai: false, time: null, text: 'video', parts: 1, accounts: [], do_not_hand_over_again: true }],
    });
    expect(text).toContain('[Check each destination in Sentworth. Don’t hand it over again.]');
    expect(text).not.toContain('not confirmed');
  });

  it('lists a kept post as saved, not sent, with its networks and its link', () => {
    const text = printList({
      total: 1,
      next_offset: null,
      posts: [
        { id: 'p3', state: 'draft', word: 'draft', made_by: { kind: 'assistant', name: 'Claude' }, made_with_ai: false, time: null, text: 'hello', parts: 1, accounts: [], do_not_hand_over_again: false, saved_not_sent: true, wanted_networks: ['tiktok', 'x'], next_step: { says: 'Press Post it now.', link: 'https://sentworth.com/start/plan?post=p3' } },
      ],
    });
    expect(text).toContain('p3  Saved, not sent  tiktok, x  “hello”  Post it now at https://sentworth.com/start/plan?post=p3');
    expect(text).not.toContain('Draft');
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
    plan: { state: 'active', says: 'On the plan.' },
    connect_links: [],
    x_posts_left_today: 10,
    tiktok_posts_left_today: null,
    ...over,
  });

  it('gives the first step and its link when nothing is connected', () => {
    const out = printAccounts(accounts({ next_step: { says: 'Start your free trial, then connect an account.', link: 'https://sentworth.com/start/plan' } }));
    expect(out).toContain('No accounts connected.\nStart your free trial, then connect an account. https://sentworth.com/start/plan');
  });

  it('gives the next step with accounts connected once the plan has ended, and lists the saved posts', () => {
    const out = printAccounts(
      accounts({
        accounts: [{ id: 'a1', network: 'x', name: 'Me', kind: 'profile', state: 'connected', groups: [], usual_times: [], posts_left_today: null, daily_limit: null, waits_for_yes: false }],
        next_step: { says: 'The person’s plan has ended. Show them this link to start it again.', link: 'https://sentworth.com/start/plan' },
        saved_posts: [{ post_id: 'p7', networks: ['instagram', 'x'], link: 'https://sentworth.com/start/plan?post=p7' }],
      }),
    );
    expect(out).not.toContain('No accounts connected');
    expect(out).toContain('The person’s plan has ended. Show them this link to start it again. https://sentworth.com/start/plan');
    expect(out).toContain('Saved, not sent');
    expect(out).toContain('  p7  instagram, x  https://sentworth.com/start/plan?post=p7');
    expect(printAccounts(accounts())).not.toContain('Saved, not sent');
  });

  it('names a network in review with its note', () => {
    const out = printAccounts(accounts({ networks_in_review: [{ network: 'instagram', note: 'Instagram is in review, expected by 23 Dec.' }] }));
    expect(out).toContain("instagram can't be connected yet: Instagram is in review, expected by 23 Dec.");
  });

  it('says the plan in its own line, and gives a connect link per network', () => {
    const out = printAccounts(
      accounts({
        plan: { state: 'no_plan', says: 'No plan yet: the 7-day free trial, then $19 a month, card first.' },
        connect_links: [
          { network: 'linkedin', account_id: null, link: 'https://sentworth.com/accounts?add=linkedin' },
          { network: 'x', account_id: 'a1', link: 'https://sentworth.com/accounts?account=a1' },
        ],
      }),
    );
    expect(out.split('\n')[1]).toBe('Plan: No plan yet: the 7-day free trial, then $19 a month, card first.');
    expect(out).toContain('  linkedin  https://sentworth.com/accounts?add=linkedin');
    expect(out).toContain('  x (reconnect a1)  https://sentworth.com/accounts?account=a1');
  });
});

describe('Sentworth’s own line words', () => {
  it('prints a line’s sentence when Sentworth sends one, with its part in a thread', () => {
    const line = post().lines[0]!;
    const text = printPost(post({ lines: [{ ...line, says: 'Waiting to go out on X (@me) today at 11:41.' }] }));
    expect(text).toContain('  Part 1: Waiting to go out on X (@me) today at 11:41.');
  });
});

it('keeps the original delivery advice for a partly published thread without guaranteeing delivery', () => {
  const says = 'Part 1 arrived. Check the remaining parts before taking action.';
  const text = printList({ total: 1, next_offset: null, posts: [{
    id: 'p5', state: 'active', word: 'did_not_arrive', made_by: { kind: 'person', name: null }, made_with_ai: false,
    parts: 2, text: 'story', time: null, do_not_hand_over_again: true,
    accounts: [{account_id:'a1', network:'x', handle:'me', state:'did_not_arrive', says, numbers:null, numbers_note:null}],
  }] });
  expect(text).toContain(says);
  expect(text).toContain('Don’t hand it over again.');
  expect(text).not.toContain('Goes out by itself');
});

it('reports nonpublic YouTube audiences even if a per-line message is missing', () => {
  for (const audience of ['private', 'unlisted'] as const) {
    const line = post().lines[0]!;
    expect(printPost(post({lines:[{...line, network:'youtube', state:'arrived', arrived_as:audience}]}))).toContain('Arrived, '+audience);
  }
});

describe('a TikTok video that waits for TikTok', () => {
  const words = 'Waiting for TikTok, which isn’t publishing new videos right now. Not the account’s fault. Sentworth sends it by itself, up to Saturday 09:30 (Asia/Tbilisi). Do not hand it in again.';
  const waiting = {
    ...post().lines[0]!,
    network: 'tiktok' as const,
    handle: 'kiln.clips',
    reason: words,
    says: `TikTok (@kiln.clips): ${words}`,
    waiting_for: 'tiktok' as const,
    goes_out_by: '2026-11-22T05:30:00Z',
  };
  const waits = post({ do_not_hand_over_again: true, note: words, lines: [waiting] });

  it('says it waits, goes out by itself and until when, and never to post it again', () => {
    for (const text of [printPost(waits), printChanged(saved({ post: waits })), printSaved(saved({ post: waits }), 'r', false)]) {
      expect(text).toContain('Waits for TikTok and goes out by itself, at the latest Sun 22 Nov, 09:30 (Tbilisi time). After that it stops and stays saved.');
      expect(text).toContain('Don’t hand it over again.');
      expect(text).not.toContain('not confirmed');
    }
  });

  it('says so even when Sentworth sends no sentence for the line, and only on the line that waits', () => {
    const live = { ...post().lines[0]!, state: 'arrived' as const, waiting_for: null, goes_out_by: null };
    const text = printPost({ ...waits, lines: [live, { ...waiting, says: '', reason: null }] });
    expect(text.match(/Waits for TikTok/g)).toHaveLength(1);
    expect(text.indexOf('Waits for TikTok')).toBeGreaterThan(text.indexOf('tiktok @kiln.clips'));
  });

  it('says nothing of it for an answer without the fields', () => {
    expect(printPost(post())).not.toContain('Waits for TikTok');
  });
});
