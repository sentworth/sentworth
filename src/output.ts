import type { operations } from './api.js';

type Ok<Name extends keyof operations> = operations[Name] extends {
  responses: { 200: { content: { 'application/json': infer Body } } };
}
  ? Body
  : never;

export type Accounts = Ok<'list_accounts'>;
export type Post = Ok<'get_post'>;
export type Saved = Ok<'create_post'>;
export type PostList = Ok<'list_posts'>;
export type Upload = Ok<'create_upload_link'>;
export type Rules = Ok<'network_rules'>;

export const NOT_CONFIRMED =
  'Sent, not confirmed: it may already be live. Don’t hand it over again.';

const WORDS: Record<string, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  sending: 'Sending',
  arrived: 'Arrived',
  did_not_arrive: 'Did not arrive',
  not_confirmed: 'Sent, not confirmed',
  will_not_go_out: 'Will not go out',
  paused: 'Paused',
  reconnect: 'Needs the account reconnected',
  waiting_for_yes: 'Waiting for your yes in Sentworth',
};
export const word = (state: string) => WORDS[state] ?? state;

// What the account list adds to a post: the person's zone, and each account's name (LinkedIn has no handle).
export type Info = { zone?: string; accounts: Map<string, { network: string; name: string }> };
export const NO_INFO: Info = { accounts: new Map() };

export function infoFrom(data: Accounts): Info {
  return {
    zone: data.time_zone,
    accounts: new Map(data.accounts.map((a) => [a.id, { network: a.network, name: a.name }])),
  };
}

const validZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

// The wall clock in the person's zone, in the site's form: "Sat 20 Mar 2027, 10:00 (Tbilisi time)". --json keeps the instant.
export function wallClock(time: string, zone: string | null | undefined, now = new Date()): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return time;
  const timeZone = zone && validZone(zone) ? zone : 'UTC';
  const part = (when: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).format(when);
  const year = part(date, { year: 'numeric' });
  const day = `${part(date, { weekday: 'short' })} ${part(date, { day: 'numeric' })} ${part(date, { month: 'short' })}${year === part(now, { year: 'numeric' }) ? '' : ` ${year}`}`;
  const clock = part(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const place = timeZone === 'UTC' ? 'UTC' : `${(timeZone.split('/').pop() ?? timeZone).replace(/_/g, ' ')} time`;
  return `${day}, ${clock} (${place})`;
}

const accountLabel = (info: Info, id: string, network: string, handle: string | null) =>
  handle
    ? `${network} @${handle.replace(/^@/, '')}`
    : info.accounts.get(id)?.name
      ? `${network} ${info.accounts.get(id)?.name ?? ''}`
      : network;

// Whether the account list is needed to say a post in full: a time to show, a missing handle or a draft's accounts.
export const needsInfoPost = (post: Post) =>
  Boolean(post.time) || post.lines.some((l) => !l.handle) || (!post.lines.length && post.accounts.length > 0);
export const needsInfoList = (data: PostList) =>
  data.posts.some((p) => Boolean(p.time) || p.accounts.some((a) => !a.handle));

export function printPost(post: Post, info: Info = NO_INFO): string {
  const out = [
    `Post ${post.id}: ${word(post.word)}. ${post.time ? `Goes out ${wallClock(post.time, post.time_zone ?? info.zone)}.` : 'No time set.'}`,
  ];
  post.parts.forEach((part, index) => {
    const n = post.parts.length > 1 ? `Part ${String(index + 1)}: ` : 'Words: ';
    out.push(`${n}${part.text}${part.media.length ? ` (${String(part.media.length)} file${part.media.length === 1 ? '' : 's'})` : ''}`);
  });
  for (const line of post.lines) {
    const bits = [
      accountLabel(info, line.account_id, line.network, line.handle),
      post.parts.length > 1 ? `part ${String(line.part + 1)}` : '',
      word(line.state),
    ].filter(Boolean);
    out.push(
      `  ${bits.join(', ')}${line.link ? `: ${line.link}` : ''}${line.reason ? ` (${line.reason})` : ''}`,
    );
  }
  if (!post.lines.length && post.accounts.length)
    out.push(
      `Goes to: ${post.accounts
        .map((id) => {
          const one = info.accounts.get(id);
          return one ? `${one.network} ${one.name}` : id;
        })
        .join(', ')}.`,
    );
  if (post.note) out.push(post.note);
  if (post.do_not_hand_over_again) out.push(NOT_CONFIRMED);
  return out.join('\n');
}

export function printSaved(saved: Saved, reference: string, fresh: boolean, info: Info = NO_INFO): string {
  const out: string[] = [];
  if (saved.already_made)
    out.push('Already handed in with this reference. Nothing new was made; here is the first answer.');
  else if (saved.saved_as_draft) out.push('Saved as a draft.');
  else if (saved.waiting_for_yes)
    out.push('Handed in. It waits for your yes in Sentworth before it goes.');
  else out.push('Handed in.');
  out.push(printPost(saved.post, info));
  if (saved.note) out.push(saved.note);
  out.push(
    fresh
      ? `Reference: ${reference} (to retry this exact post, give --reference ${reference}).`
      : `Reference: ${reference}.`,
  );
  return out.join('\n');
}

export function printAccounts(data: Accounts): string {
  const out = [`Time zone: ${data.time_zone}. Time now: ${data.time_now}.`];
  if (!data.accounts.length) out.push('No accounts connected. Connect one under Accounts in Sentworth.');
  for (const a of data.accounts) {
    const extra = [
      a.state === 'broken' ? 'needs reconnecting' : '',
      a.waits_for_yes ? 'Approve before posting is on' : '',
      a.posts_left_today !== null ? `${String(a.posts_left_today)} posts left today` : '',
      a.groups.length ? `groups: ${a.groups.join(', ')}` : '',
      a.usual_times.length ? `usual times: ${a.usual_times.join(', ')}` : '',
    ].filter(Boolean);
    out.push(`${a.id}  ${a.network}  ${a.name}${extra.length ? `  (${extra.join('; ')})` : ''}`);
  }
  if (data.groups.length)
    out.push(`Groups: ${data.groups.map((g) => `${g.name} (${String(g.account_ids.length)})`).join(', ')}`);
  out.push(`X posts left today: ${String(data.x_posts_left_today)}.${data.tiktok_posts_left_today !== null ? ` TikTok posts left today: ${String(data.tiktok_posts_left_today)}.` : ''}`);
  return out.join('\n');
}

export function printList(data: PostList, info: Info = NO_INFO): string {
  if (!data.posts.length) return 'No posts match.';
  const out = data.posts.map((p) => {
    const where = p.accounts.map((a) => accountLabel(info, a.account_id, a.network, a.handle)).join(', ');
    const text = p.text.length > 60 ? `${p.text.slice(0, 57)}...` : p.text;
    return `${p.id}  ${word(p.word)}  ${p.time ? wallClock(p.time, info.zone) : 'no time'}  ${where}  “${text}”${p.do_not_hand_over_again ? '  [Sent, not confirmed: don’t hand it over again]' : ''}`;
  });
  out.push(
    data.next_offset === null
      ? `${String(data.total)} in all.`
      : `${String(data.total)} in all. More: --offset ${String(data.next_offset)}.`,
  );
  return out.join('\n');
}

const LABELS: Record<string, string> = {
  limit: 'Most characters',
  shortLimit: 'Most characters',
  longLimit: 'Most characters for a long post (accounts that have long posts)',
  videoLimit: 'Most characters with a video',
  photoLimit: 'Most characters with photos',
  titleLimit: 'Most characters in the title',
  descriptionBytes: 'Longest description',
  textBytes: 'Most bytes of text',
  hashtags: 'Most hashtags',
  links: 'Most links',
  maxParts: 'Most parts in a thread',
  maxFiles: 'Most files in a post',
  maxPictures: 'Most pictures',
  maxPhotos: 'Most photos',
  imageBytes: 'Biggest picture',
  gifBytes: 'Biggest GIF',
  photoBytes: 'Biggest photo',
  pictureBytes: 'Biggest picture',
  videoBytes: 'Biggest video',
  bytes: 'Biggest file',
  shortestMs: 'Shortest video',
  longestMs: 'Longest video',
  shortLongestMs: 'Longest video that counts as a Short',
  tallest: 'Tallest picture (width over height)',
  widest: 'Widest picture (width over height)',
  dailyPosts: 'Posts per account in any 24 hours',
  gapMs: 'Gap between one video’s accounts',
  sameTextMs: 'Wait before the same text again',
  types: 'Picture types',
  reel: 'Reel',
  story: 'Story',
};
const label = (key: string) =>
  LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());

const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;
const size = (bytes: number) => {
  const mb = bytes / 1024 ** 2;
  return mb >= 1024 ? `${String(+(mb / 1024).toFixed(1))} GB` : `${String(+mb.toFixed(1))} MB`;
};
const span = (ms: number) =>
  ms >= 3_600_000
    ? plural(+(ms / 3_600_000).toFixed(1), 'hour')
    : ms >= 120_000
      ? plural(+(ms / 60_000).toFixed(1), 'minute')
      : plural(+(ms / 1000).toFixed(1), 'second');

function ruleValue(key: string, value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'number') {
    if (/Ms$/.test(key)) return span(value);
    if (/^(descriptionBytes|textBytes)$/.test(key)) return `${String(value)} bytes`;
    if (/Bytes$/.test(key) || key === 'bytes') return size(value);
  }
  return String(value);
}

function ruleLines(rules: Record<string, unknown>, indent: string): string[] {
  return Object.entries(rules).flatMap(([key, value]) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? [`${indent}${label(key)}:`, ...ruleLines(value as Record<string, unknown>, `${indent}  `)]
      : [`${indent}${label(key)}: ${ruleValue(key, value)}`],
  );
}

export function printRules(data: Rules): string {
  return data.networks
    .map((n) => {
      const out = [`${n.name}`];
      out.push(`  Later parts: ${n.replies === 'thread' ? 'a thread of replies' : n.replies === 'first_comment' ? 'the second part is a first comment' : 'not supported (one part only)'}.`);
      if (n.part_gap_ms) out.push(`  Gap between parts: ${span(n.part_gap_ms)}.`);
      if (n.daily_posts) out.push(`  Posts per account in 24 hours: ${String(n.daily_posts)}.`);
      if (n.account_gap_ms) out.push(`  Gap between this network's accounts: ${span(n.account_gap_ms)}.`);
      // The daily count and the account gap are already said above.
      const { dailyPosts: _daily, gapMs: _gap, ...rest } = n.rules as Record<string, unknown>;
      out.push(...ruleLines(rest, '  '));
      return out.join('\n');
    })
    .join('\n\n');
}

export function printUpload(link: Upload): string {
  const out = [
    `Drop page: ${link.url} (until ${link.expires_at}, up to ${String(Math.round(link.max_bytes / 1024 ** 2))} MB a file).`,
    'Anyone with this link can add files.',
  ];
  for (const d of link.dropped)
    out.push(`  ${d.media_id}  ${d.file_name}  ${d.state}${d.refusal ? ` (${d.refusal})` : ''}`);
  return out.join('\n');
}
