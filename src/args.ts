import { randomUUID } from 'node:crypto';

import { usage } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

// A flag given once comes as a string, given again as an array, left out as undefined.
export function many(value: unknown): string[] {
  if (value === undefined || value === null || value === false) return [];
  return (Array.isArray(value) ? value : [value]).map(String);
}

export type TimeFlags = {
  at?: string;
  'next-usual-time'?: boolean;
  now?: boolean;
  draft?: boolean;
  'time-zone'?: string;
};

export const TIME_WORDS = '--at <time>, --next-usual-time, --now or --draft';

// Exactly one of the four, so a post never goes out at a time nobody chose. A change may give none: the time stays.
export function timeChoice(flags: TimeFlags, mayLeaveOut = false) {
  const chosen = [
    flags.at !== undefined && flags.at !== '' ? 'at' : null,
    flags['next-usual-time'] ? 'next' : null,
    flags.now ? 'now' : null,
    flags.draft ? 'draft' : null,
  ].filter((one) => one !== null);
  // Refused here, before the server: the person is told nothing was kept, as the server's refusals say.
  const kept = mayLeaveOut ? 'Nothing was changed.' : 'Nothing was saved.';
  if (mayLeaveOut && chosen.length === 0) {
    if (flags['time-zone'])
      throw usage(`--time-zone only goes with --at. ${kept}`);
    return {};
  }
  if (chosen.length !== 1) {
    throw usage(
      chosen.length === 0
        ? `Say when it goes: give exactly one of ${TIME_WORDS}. ${kept}`
        : `Give only one of ${TIME_WORDS}; you gave ${String(chosen.length)}. ${kept}`,
    );
  }
  if (flags['time-zone'] && chosen[0] !== 'at') {
    throw usage(`--time-zone only goes with --at. ${kept}`);
  }
  switch (chosen[0]) {
    case 'at':
      return {
        time: flags.at,
        ...(flags['time-zone'] ? { time_zone: flags['time-zone'] } : {}),
      };
    case 'next':
      return { next_usual_time: true };
    case 'now':
      return { now: true };
    default:
      return { draft: true };
  }
}

// A retry with the same reference makes one post, so a fresh one is made and printed when none is given.
export function referenceFor(given: string | undefined) {
  if (given !== undefined && given.trim() === '')
    throw usage('--reference can’t be empty.');
  return given?.trim()
    ? { reference: given.trim(), fresh: false }
    : { reference: `cli-${randomUUID()}`, fresh: true };
}

export const ALT_TEXT_LIMIT = 1000;

export type MediaArg =
  | { kind: 'id'; id: string }
  | { kind: 'url'; url: string }
  | { kind: 'file'; path: string };

export function mediaArg(value: string): MediaArg {
  if (isUuid(value)) return { kind: 'id', id: value };
  if (/^https:\/\//i.test(value)) return { kind: 'url', url: value };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value))
    throw usage(`“${value}” must be a file on this computer or an https address.`);
  return { kind: 'file', path: value };
}

export type PostFlags = TimeFlags & {
  text?: string;
  part?: unknown;
  picture?: unknown;
  alt?: unknown;
  account?: unknown;
  network?: unknown;
  group?: string;
  reference?: string;
  'made-with-ai'?: boolean;
  'youtube-privacy'?: string;
  'pinterest-board'?: string;
  'pinterest-title'?: string;
  'pinterest-link'?: string;
  'no-signature'?: boolean;
  'first-comment'?: string;
};

export type UpdateFlags = Omit<PostFlags, 'reference' | 'first-comment'>;

export const NETWORKS = [
  'x',
  'instagram',
  'tiktok',
  'facebook',
  'threads',
  'youtube',
  'linkedin',
  'bluesky',
  'telegram',
  'pinterest',
  'discord',
] as const;

export const PRIVACY = ['public', 'unlisted', 'private'] as const;
export const TABS = ['all', 'drafts', 'attention', 'sent'] as const;
export const MADE_BY = ['person', 'assistant', 'program'] as const;
export const STATES = [
  'draft',
  'scheduled',
  'sending',
  'arrived',
  'did_not_arrive',
  'not_confirmed',
  'will_not_go_out',
  'paused',
  'reconnect',
  'waiting_for_yes',
] as const;

// One of a fixed list, checked here so a slip costs a plain line and exit 2, not a call.
export function oneOf(what: string, value: string, allowed: readonly string[]): string {
  const given = value.toLowerCase();
  if (!allowed.includes(given)) throw usage(`“${value}” is not ${what}. Use one of: ${allowed.join(', ')}.`);
  return given;
}

export const checkNetwork = (value: string) => oneOf('a network here', value, NETWORKS);

export function checkPostId(value: string): string {
  if (!isUuid(value))
    throw usage(`“${value}” is not a post id. An id looks like 3f8a2b3c-1111-4222-8333-444455556666; “sentworth list” shows them.`);
  return value;
}

// `npx sentworth nonsense` is an unknown command, not an argument to setup.
export function unknownCommand(given: string, known: readonly string[]) {
  if (known.includes(given)) return usage(`Put the command first, then its options: sentworth ${given} --url …`);
  return usage(`No such command: ${given}\nCommands: ${known.join(', ')}. Run “sentworth --help” for what each does.`);
}

// The words, files and places a post or a change names, checked before any file is uploaded or name looked up.
function readContent(flags: PostFlags) {
  const parts = many(flags.part);
  if (flags.text !== undefined && parts.length)
    throw usage('Use --text for one post or --part (more than once) for a thread, not both.');
  const media = many(flags.picture).map(mediaArg);
  const alts = many(flags.alt).map((one) => one.trim());
  if (alts.length > media.length)
    throw usage('There are more --alt descriptions than --picture files. Each --alt describes the --picture in the same place.');
  const long = alts.findIndex((one) => one.length > ALT_TEXT_LIMIT);
  if (long >= 0)
    throw usage(`Description ${String(long + 1)} is ${String(alts[long]?.length)} characters; the most is ${String(ALT_TEXT_LIMIT)}.`);
  const pinterest = {
    ...(flags['pinterest-board'] !== undefined ? { board: flags['pinterest-board'] } : {}),
    ...(flags['pinterest-title'] !== undefined ? { title: flags['pinterest-title'] } : {}),
    ...(flags['pinterest-link'] !== undefined ? { link: flags['pinterest-link'] } : {}),
  };
  const firstComment = flags['first-comment'];
  if (firstComment !== undefined) {
    if (parts.length) throw usage('--first-comment goes with --text. In a thread, give the comment as the second --part.');
    if (flags.text === undefined && !media.length) throw usage('--first-comment needs a post to sit under: give --text or --picture.');
    if (firstComment.trim() === '') throw usage('--first-comment can’t be empty.');
  }
  return {
    parts,
    text: flags.text,
    firstComment,
    media,
    alts,
    accounts: many(flags.account),
    networks: many(flags.network).map(checkNetwork),
    group: flags.group,
    madeWithAi: flags['made-with-ai'] === true,
    noSignature: flags['no-signature'] === true,
    youtubePrivacy: flags['youtube-privacy']
      ? (oneOf('a YouTube privacy', flags['youtube-privacy'], PRIVACY) as (typeof PRIVACY)[number])
      : undefined,
    pinterest: Object.keys(pinterest).length ? pinterest : undefined,
  };
}

export function readPostFlags(flags: PostFlags) {
  const content = readContent(flags);
  if (content.text === undefined && !content.parts.length && !content.media.length)
    throw usage('Give the words with --text, or a thread with --part for each part.');
  if (!content.accounts.length && !content.networks.length && !content.group)
    throw usage('Say where it goes: --account, --network or --group.');
  return { ...content, time: timeChoice(flags), ...referenceFor(flags.reference) };
}

// A change names only what changes; what it leaves out stays as it was.
export function readUpdateFlags(flags: UpdateFlags) {
  const content = readContent(flags);
  const time = timeChoice(flags, true);
  const changes =
    content.text !== undefined ||
    content.parts.length > 0 ||
    content.media.length > 0 ||
    content.accounts.length > 0 ||
    content.networks.length > 0 ||
    Boolean(content.group) ||
    Object.keys(time).length > 0 ||
    content.madeWithAi ||
    content.noSignature ||
    content.youtubePrivacy !== undefined ||
    content.pinterest !== undefined;
  if (!changes)
    throw usage(
      `Say what to change: the words (--text or --part), --picture, where it goes (--account, --network or --group), when (${TIME_WORDS}), --made-with-ai, --no-signature, --youtube-privacy, --pinterest-board, --pinterest-title or --pinterest-link.`,
    );
  return { ...content, time };
}
