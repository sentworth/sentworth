import type { operations } from './api.js';

type Ok<Name extends keyof operations> = operations[Name] extends {
  responses: { 200: { content: { 'application/json': infer Body } } };
}
  ? Body
  : never;

// Answers from before saved posts leave these out.
type Step = { says: string; link: string };
type SavedFields = { saved_not_sent?: boolean; wanted_networks?: string[] | null; next_step?: Step | null };
type SavedPost = { post_id: string; networks: string[]; link: string };
type Before<T> = Omit<T, keyof SavedFields> & SavedFields;
// Answers from before TikTok videos waited leave these out.
type WaitFields = { waiting_for?: 'tiktok' | null; goes_out_by?: string | null };
type Line = Omit<Ok<'get_post'>['lines'][number], keyof WaitFields> & WaitFields;

export type Accounts = Omit<Ok<'list_accounts'>, 'saved_posts'> & { saved_posts?: SavedPost[] };
export type Post = Omit<Before<Ok<'get_post'>>, 'lines'> & { lines: Line[] };
export type Saved = Omit<Ok<'create_post'>, 'post'> & { post: Post };
type ListItem = Before<Ok<'list_posts'>['posts'][number]>;
export type PostList = Omit<Ok<'list_posts'>, 'posts'> & { posts: ListItem[] };
export type Upload = Ok<'create_upload_link'>;
type Rule = Ok<'network_rules'>['networks'][number] & { late_note?: string };
export type Rules = Omit<Ok<'network_rules'>, 'networks'> & { networks: Rule[] };
export type Cancelled = Ok<'cancel_post'> & { only_waiting_videos?: boolean };
export type Results = Ok<'list_results'>;
export type Boards = Ok<'list_boards'>;

export const NOT_CONFIRMED =
  'Sent, not confirmed: it may already be live. Don’t hand it over again.';
// do_not_hand_over_again is also true for a line that waits and goes out by itself (a video on a later YouTube day).
export const WAITS_BY_ITSELF = 'Check each destination in Sentworth. Don’t hand it over again.';
export const unconfirmed = (post: Post) => post.word === 'not_confirmed' || post.lines.some((l) => l.state === 'not_confirmed');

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

const ARRIVED_AS: Record<string, string> = {
  private: 'private',
  unlisted: 'unlisted',
  friends: 'friends only',
  followers: 'followers only',
  in_inbox: 'in the account’s inbox on the network, to finish and publish there',
  only_you: 'only the account’s owner can see it',
};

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

// One line of a list: a post's words on one row, cut at 60.
const short = (words: string) => {
  const text = words.replace(/\s+/g, ' ').trim();
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
};

type Numbers = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  saves?: number | null;
  clicks?: number | null;
  read_at: string;
} | null;
const count = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

// A network leaves out what it doesn't count; with no numbers, the note says why.
function numbersWords(numbers: Numbers, note: string | null, zone: string | null | undefined): string | null {
  if (!numbers) return note;
  const said = [
    numbers.views === null ? '' : count(numbers.views, 'view'),
    numbers.likes === null ? '' : count(numbers.likes, 'like'),
    numbers.comments === null ? '' : count(numbers.comments, 'comment'),
    numbers.saves == null ? '' : count(numbers.saves, 'save'),
    numbers.clicks == null ? '' : count(numbers.clicks, 'link click'),
  ].filter(Boolean);
  return `${said.length ? said.join(', ') : 'No numbers'}, read ${wallClock(numbers.read_at, zone)}`;
}

// Whether the account list is needed to say a post in full: a time to show, a missing handle or a draft's accounts.
export const needsInfoPost = (post: Post) =>
  Boolean(post.time) ||
  post.lines.some((l) => !l.handle || l.numbers || l.goes_out_by) ||
  (!post.lines.length && post.accounts.length > 0);
export const needsInfoList = (data: PostList) =>
  data.posts.some((p) => Boolean(p.time) || p.accounts.some((a) => !a.handle || a.numbers));

const ENDED = new Set(['arrived', 'did_not_arrive', 'not_confirmed', 'will_not_go_out']);

const cancelledBy = (by: NonNullable<Post['cancelled_by']>) =>
  by.kind === 'person'
    ? 'Cancelled by the person'
    : by.kind === 'assistant'
      ? `Cancelled by the assistant ${by.name ?? ''}`.trimEnd()
      : `Cancelled by a program${by.name ? ` (key: ${by.name})` : ''}`;

// A kept post has no time to go out: only the person's "Post it now" sends it.
export function printPost(post: Post, info: Info = NO_INFO, kept = false): string {
  const isKept = kept || post.saved_not_sent === true;
  const step = isKept ? post.next_step : null;
  const out = [
    isKept
      ? `Post ${post.id}: Saved, not sent.`
      : `Post ${post.id}: ${word(post.word)}. ${post.time ? `${ENDED.has(post.word) ? 'Was set for' : post.do_not_hand_over_again ? 'Set for' : 'Goes out'} ${wallClock(post.time, post.time_zone ?? info.zone)}.` : 'No time set.'}`,
  ];
  post.parts.forEach((part, index) => {
    const n = post.parts.length > 1 ? `Part ${String(index + 1)}: ` : 'Words: ';
    out.push(`${n}${part.text}${part.media.length ? ` (${String(part.media.length)} file${part.media.length === 1 ? '' : 's'})` : ''}`);
  });
  if (isKept && post.wanted_networks?.length) out.push(`Networks it asked for: ${post.wanted_networks.join(', ')}.`);
  for (const line of post.lines) {
    const bits = [
      accountLabel(info, line.account_id, line.network, line.handle),
      post.parts.length > 1 ? `part ${String(line.part + 1)}` : '',
      word(line.state),
      (line.arrived_as && ARRIVED_AS[line.arrived_as]) ?? '',
    ].filter(Boolean);
    // Sentworth's own sentence for the line, when it sends one, says the state, its time or link, and what to do.
    const part = post.parts.length > 1 ? `Part ${String(line.part + 1)}: ` : '';
    out.push(
      line.says
        ? `  ${part}${line.says}`
        : `  ${bits.join(', ')}${line.link ? `: ${line.link}` : ''}${line.reason ? ` (${line.reason})` : ''}`,
    );
    if (line.waiting_for === 'tiktok')
      out.push(
        `    Waits for TikTok and goes out by itself${line.goes_out_by ? `, at the latest ${wallClock(line.goes_out_by, post.time_zone ?? info.zone)}. After that it stops and stays saved` : ''}.`,
      );
    const numbers = numbersWords(line.numbers, line.numbers_note, post.time_zone ?? info.zone);
    if (numbers) out.push(`    ${numbers}`);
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
  if (post.cancelled_by) out.push(`${cancelledBy(post.cancelled_by)} on ${wallClock(post.cancelled_by.at, post.time_zone ?? info.zone)}.`);
  // For a kept post the note repeats next_step's words and link, for readers that don't know next_step.
  if (step) out.push(step.says, step.link);
  else if (post.note) out.push(post.note);
  for (const warning of post.warnings) out.push(`Warning: ${warning}`);
  if (unconfirmed(post)) out.push(NOT_CONFIRMED);
  else if (post.do_not_hand_over_again) out.push(WAITS_BY_ITSELF);
  return out.join('\n');
}

const ownWarnings = (saved: Saved) =>
  saved.warnings.filter((w) => !saved.post.warnings.includes(w)).map((w) => `Warning: ${w}`);

export const SAVED_NOT_SENT = 'Saved, not sent: nothing went out. It is kept, so don’t hand it over again.';

// With no plan or no account on a network, the post is kept: the words and the one link where the person presses "Post it now", said once.
function keptLines(saved: Saved, printed: string): string[] {
  const step = saved.next_step;
  const out = step && !printed.includes(step.link) ? [step.says, step.link] : [];
  if (saved.note && saved.note !== step?.says && !printed.includes(saved.note)) out.push(saved.note);
  return out;
}

export function printSaved(saved: Saved, reference: string, fresh: boolean, info: Info = NO_INFO): string {
  const out: string[] = [];
  const kept = saved.saved_not_sent === true;
  if (saved.already_made)
    out.push('Already handed in with this reference. Nothing new was made; here is the first answer.');
  if (kept) out.push(SAVED_NOT_SENT);
  else if (!saved.already_made)
    out.push(
      saved.saved_as_draft
        ? 'Saved as a draft.'
        : saved.waiting_for_yes
          ? 'Handed in. It waits for your yes in Sentworth before it goes.'
          : 'Handed in.',
    );
  const printed = printPost(saved.post, info, kept);
  out.push(printed, ...ownWarnings(saved));
  if (kept) out.push(...keptLines(saved, printed));
  else if (saved.note) out.push(saved.note);
  out.push(
    fresh
      ? `Reference: ${reference} (to retry this exact post, give --reference ${reference}).`
      : `Reference: ${reference}.`,
  );
  return out.join('\n');
}

export function printChanged(saved: Saved, info: Info = NO_INFO): string {
  const kept = saved.saved_not_sent === true;
  const printed = printPost(saved.post, info, kept);
  const out = [
    kept
      ? `Changed. ${SAVED_NOT_SENT}`
      : saved.saved_as_draft
        ? 'Changed. It is saved as a draft.'
        : saved.waiting_for_yes
          ? 'Changed. It waits for your yes in Sentworth before it goes.'
          : 'Changed.',
    printed,
    ...ownWarnings(saved),
  ];
  if (kept) out.push(...keptLines(saved, printed));
  else if (saved.note) out.push(saved.note);
  return out.join('\n');
}

export function printAccounts(data: Accounts): string {
  const out = [`Time zone: ${data.time_zone}. Time now: ${data.time_now}.`];
  if (data.plan) out.push(`Plan: ${data.plan.says}`);
  if (!data.accounts.length) out.push(data.next_step ? 'No accounts connected.' : 'No accounts connected. Connect one under Accounts in Sentworth.');
  // Also set when the plan has ended, with accounts still connected.
  if (data.next_step) out.push(`${data.next_step.says} ${data.next_step.link}`);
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
  for (const r of data.networks_in_review) out.push(`${r.network} can't be connected yet: ${r.note}`);
  if (data.connect_links?.length)
    out.push(
      'Connect links (the person opens one to add that network, or to reconnect the account named):',
      ...data.connect_links.map((l) => `  ${l.network}${l.account_id ? ` (reconnect ${l.account_id})` : ''}  ${l.link}`),
    );
  if (data.saved_posts?.length)
    out.push(
      'Saved, not sent (nothing went out; don’t hand these over again). The person presses Post it now at each link:',
      ...data.saved_posts.map((s) => `  ${s.post_id}  ${s.networks.join(', ')}  ${s.link}`),
    );
  out.push(`Shared X units left today: ${String(data.x_posts_left_today)}. Check each profile’s own limits.${data.tiktok_posts_left_today !== null ? ` TikTok posts left today: ${String(data.tiktok_posts_left_today)}.` : ''}`);
  return out.join('\n');
}

export const printBoards = ({ boards }: Boards): string =>
  boards.length
    ? boards.map((b) => `${b.id}  ${b.name}`).join('\n')
    : 'No boards on this account. Make one on Pinterest first.';

export function printList(data: PostList, info: Info = NO_INFO): string {
  if (!data.posts.length) return 'No posts match.';
  const out = data.posts.map((p) => {
    const text = short(p.text);
    if (p.saved_not_sent)
      return `${p.id}  Saved, not sent  ${p.wanted_networks?.join(', ') ?? ''}  “${text}”${p.next_step ? `  Post it now at ${p.next_step.link}` : ''}`;
    const where = p.accounts.map((a) => a.says || accountLabel(info, a.account_id, a.network, a.handle)).join(' · ');
    const numbers = p.accounts
      .filter((a) => a.numbers)
      .map((a) => `\n    ${accountLabel(info, a.account_id, a.network, a.handle)}: ${numbersWords(a.numbers, null, info.zone) ?? ''}`);
    return `${p.id}  ${word(p.word)}  ${p.time ? wallClock(p.time, info.zone) : 'no time'}  ${where}  “${text}”${p.do_not_hand_over_again ? (p.word === 'not_confirmed' || p.accounts.some((a) => a.state === 'not_confirmed') ? '  [Sent, not confirmed: don’t hand it over again]' : '  [Check each destination in Sentworth. Don’t hand it over again.]') : ''}${numbers.join('')}`;
  });
  out.push(
    data.next_offset === null
      ? `${String(data.total)} in all.`
      : `${String(data.total)} in all. More: --offset ${String(data.next_offset)}.`,
  );
  return out.join('\n');
}

export function printResults(data: Results, info: Info = NO_INFO): string {
  if (!data.results.length) return 'No posts arrived in the last 30 days.';
  const out = data.results.flatMap((r) => {
    const text = short(r.text);
    return [
      `${r.post_id}  “${text}”`,
      ...r.accounts.map(
        (a) =>
          `  ${accountLabel(info, a.account_id, a.network, a.handle)}, arrived ${wallClock(a.arrived_at, info.zone)}: ${numbersWords(a.numbers, a.numbers_note, info.zone) ?? 'no numbers'}${a.link ? `  ${a.link}` : ''}`,
      ),
    ];
  });
  if (data.refreshing) out.push('Fresh numbers are being read: ask again in a minute.');
  return out.join('\n');
}

const LABELS: Record<string, string> = {
  limit: 'Most characters',
  shortLimit: 'Most characters',
  longLimit: 'Most characters for a long post (accounts that have long posts)',
  videoLimit: 'Most characters with a video',
  photoLimit: 'Most characters with photos',
  titleLimit: 'Most characters in the title',
  linkLimit: 'Most characters in the link',
  descriptionBytes: 'Longest description',
  textBytes: 'Most bytes of text',
  hashtags: 'Most hashtags',
  mentions: 'Most @mentions',
  maxCashtags: 'Most cashtags ($TICKER) in a post',
  fancyLetters: 'Fancy letters (bold, italic, script)',
  links: 'Most links',
  maxParts: 'Most parts in a thread',
  maxFiles: 'Most files in a post',
  maxPictures: 'Most pictures',
  maxPhotos: 'Most photos',
  imageBytes: 'Biggest picture',
  gifBytes: 'Biggest GIF',
  photoBytes: 'Biggest photo',
  pictureBytes: 'Biggest picture',
  captionLimit: 'Most characters under a picture or video',
  pictureSides: 'Most pixels, width and height added',
  pictureRatio: 'Longest side over shortest side',
  videoBytes: 'Biggest video',
  altTextLimit: 'Most characters in a picture’s description (alt text)',
  videoTypes: 'Video types',
  videoShortestMs: 'Shortest video',
  videoLongestMs: 'Longest video',
  videoLeastBytes: 'Smallest video',
  videoMostBytes: 'Biggest video',
  bytes: 'Biggest file',
  shortestMs: 'Shortest video',
  longestMs: 'Longest video',
  shortLongestMs: 'Longest video that counts as a Short',
  tallest: 'Tallest picture (width over height)',
  widest: 'Widest picture (width over height)',
  dailyPosts: 'Posts per account in any 24 hours',
  gapMs: 'Gap between one video’s accounts',
  sameTextMs: 'Wait before the same text again',
  privacy: 'Who can watch it',
  sharedDailyUploads: 'Uploads a day, shared by everyone on Sentworth',
  personDailyUploads: 'Uploads a day for each person',
  types: 'Picture types',
  reel: 'Reel',
  story: 'Story',
};
const label = (key: string) =>
  LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());

const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;
const size = (bytes: number) => {
  const mb = bytes / 1024 ** 2;
  if (mb < 1) return `${String(Math.round(bytes / 1024))} KB`;
  return mb >= 1024 ? `${String(+(mb / 1024).toFixed(1))} GB` : `${String(+mb.toFixed(1))} MB`;
};
const span = (ms: number) =>
  ms >= 2 * 86_400_000 && ms % 86_400_000 === 0
    ? plural(ms / 86_400_000, 'day')
    : ms >= 3_600_000
    ? plural(+(ms / 3_600_000).toFixed(1), 'hour')
    : ms >= 120_000
      ? plural(+(ms / 60_000).toFixed(1), 'minute')
      : plural(+(ms / 1000).toFixed(1), 'second');

const FANCY_REFUSED = 'refused, write in normal letters';

function ruleValue(key: string, value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (key === 'fancyLetters' && typeof value === 'boolean') return value ? 'allowed' : FANCY_REFUSED;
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

// The plain names `limits` carries, said as the old figures are. Anything not named here is spelled out from its name.
const LIMIT_LABELS: Record<string, string> = {
  text_max_characters: 'Most characters',
  text_max_characters_long_post: LABELS.longLimit as string,
  text_max_characters_video: 'Most characters with a video',
  text_max_characters_photo: 'Most characters with photos',
  caption_max_characters: 'Most characters under a picture or video',
  title_max_characters: 'Most characters in the title',
  link_max_characters: 'Most characters in the link',
  alt_text_max_characters: 'Most characters in a picture’s description (alt text)',
  text_max_bytes: 'Most bytes of text',
  description_max_bytes: 'Longest description',
  max_hashtags: 'Most hashtags',
  max_mentions: 'Most @mentions',
  max_cashtags: 'Most cashtags ($TICKER) in a post',
  fancy_letters_allowed: 'Fancy letters (bold, italic, script)',
  max_links: 'Most links',
  max_parts: 'Most parts in a thread',
  max_pictures: 'Most pictures',
  max_photos: 'Most photos',
  max_files: 'Most files in a post',
  picture_max_bytes: 'Biggest picture',
  photo_max_bytes: 'Biggest photo',
  gif_max_bytes: 'Biggest GIF',
  video_max_bytes: 'Biggest video',
  video_min_bytes: 'Smallest video',
  picture_types: 'Picture types',
  video_types: 'Video types',
  video_shortest_seconds: 'Shortest video',
  video_longest_seconds: 'Longest video',
  short_longest_seconds: 'Longest video that counts as a Short',
  same_text_wait_seconds: 'Wait before the same text again',
  gap_between_posts_seconds: 'Gap between posts on one account',
  picture_width_over_height_min: 'Tallest picture (width over height)',
  picture_width_over_height_max: 'Widest picture (width over height)',
  picture_max_width_plus_height_pixels: 'Most pixels, width and height added',
  picture_longest_over_shortest_side_max: 'Longest side over shortest side',
  uploads_per_day_for_all_of_sentworth: 'Uploads a day, shared by everyone on Sentworth',
  uploads_per_day_per_person: 'Uploads a day for each person',
  privacy_choices: 'Who can watch it',
  privacy_until_audit: 'Until the network’s audit passes',
  reel: 'Reel',
  story: 'Story',
};
const limitLabel = (key: string) =>
  LIMIT_LABELS[key] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function limitValue(key: string, value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (key === 'fancy_letters_allowed' && typeof value === 'boolean') return value ? 'allowed' : FANCY_REFUSED;
  if (typeof value === 'number') {
    if (/_seconds$/.test(key)) return span(value * 1000);
    if (/^(text_max_bytes|description_max_bytes)$/.test(key)) return `${String(value)} bytes`;
    if (/_bytes$/.test(key)) return size(value);
  }
  return String(value);
}

function limitLines(limits: Record<string, unknown>, indent: string): string[] {
  return Object.entries(limits).flatMap(([key, value]) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? [`${indent}${limitLabel(key)}:`, ...limitLines(value as Record<string, unknown>, `${indent}  `)]
      : [`${indent}${limitLabel(key)}: ${limitValue(key, value)}`],
  );
}

const seconds = (plain: number | null | undefined, ms: number | null | undefined) =>
  plain ?? (ms ? ms / 1000 : null);

export function printRules(data: Rules): string {
  return data.networks
    .map((n) => {
      const out = [`${n.name}`];
      // Telegram and Discord post to a channel, where a second part is a second message.
      const channel = n.name === 'Telegram' || n.name === 'Discord';
      out.push(`  Later parts: ${channel ? 'the second part is a second message in the channel' : n.replies === 'thread' ? 'a thread of replies' : n.replies === 'first_comment' ? 'the second part is a first comment' : 'not supported (one part only)'}.`);
      const partGap = seconds(n.gap_between_parts_seconds, n.part_gap_ms);
      if (partGap) out.push(`  Gap between parts: ${span(partGap * 1000)}.`);
      const daily = n.posts_per_day ?? n.daily_posts;
      const dailyNote = n.posts_per_day_note ?? n.daily_posts_note;
      if (daily) out.push(`  Posts per account in 24 hours: ${String(daily)}.${dailyNote ? ` ${dailyNote}` : ''}`);
      const accountGap = seconds(n.gap_between_accounts_seconds, n.account_gap_ms);
      if (accountGap) out.push(`  Gap between this network's accounts: ${span(accountGap * 1000)}.`);
      if (n.late_note) out.push(`  ${n.late_note}`);
      // The daily count and the account gap are already said above.
      if (n.limits && Object.keys(n.limits).length) {
        const {
          posts_per_day: _daily,
          gap_between_accounts_seconds: _accounts,
          gap_between_messages_seconds: messages,
          ...rest
        } = n.limits;
        // On Telegram and Discord the gap is between messages in one channel, not between accounts.
        if (typeof messages === 'number') out.push(`  Gap between messages in a channel: ${span(messages * 1000)}.`);
        out.push(...limitLines(rest, '  '));
        return out.join('\n');
      }
      const { dailyPosts: _oldDaily, gapMs: gap, ...rest } = n.rules as Record<string, unknown>;
      if (channel && typeof gap === 'number') out.push(`  Gap between messages in a channel: ${span(gap)}.`);
      out.push(...ruleLines(rest, '  '));
      return out.join('\n');
    })
    .join('\n\n');
}

// With another account's post out already, only the TikTok videos that still waited are cancelled, not the post.
export function printCancelled(id: string, done: Cancelled): string {
  const what = done.only_waiting_videos
    ? `Post ${id} stays, without the TikTok videos that still waited.`
    : done.already_cancelled
      ? `Post ${id} was already cancelled.`
      : `Cancelled post ${id}.`;
  return `${what}${done.says ? ` ${done.says}` : ''}`;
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
