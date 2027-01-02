// Builds skills/sentworth/SKILL.md from scripts/skill-template.md, the server's instructions and the networks' rules
// (data/*.json, copied from Sentworth's contract), and copies the connector's skills into hermes/, since a Hermes package
// can't reach outside its own folder. Run `node scripts/make-skill.mjs --check` to see whether they are current.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const rules = JSON.parse(read('data/network-rules.json'));
const { instructions } = JSON.parse(read('data/instructions.json'));
// The skill names the release it was made with: an unpinned `npx` runs whatever is newest, which scanners flag.
const { version } = JSON.parse(read('package.json'));

// The server's words name its tools; this tool's commands do the same jobs.
const COMMANDS = {
  list_accounts: '`sentworth accounts`',
  create_post: '`sentworth post`',
  get_post: '`sentworth get`',
  create_upload_link: '`sentworth upload`',
  list_results: '`sentworth results`',
  list_boards: '`sentworth boards`',
  do_not_hand_over_again: 'a post that says so',
};
const rulesBlock = instructions
  .split(/(?<=\.)\s+/)
  .map((sentence) =>
    sentence
      .replace(/\(do_not_hand_over_again\)/g, '')
      .replace(/\bcall list_results\b/g, 'run list_results')
      .replace('that account’s pinterest.board', '`--pinterest-board`')
      .replace(/\b(list_accounts|create_post|get_post|create_upload_link|list_results|list_boards)\b/g, (name) => COMMANDS[name])
      .replace(/\s+/g, ' ')
      .replace(/ ([.:])/g, '$1'),
  )
  .map((sentence) => `- ${sentence}`)
  .join('\n');

const LABELS = {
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
  videoSideLeast: 'Fewest pixels on each side of a video',
  videoSideMost: 'Most pixels on each side of a video',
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
  postGapMs: 'Gap between posts on one account',
  privacy: 'Who can watch it',
  privacy_until_audit: 'Until the network’s audit passes',
  sharedDailyUploads: 'Uploads a day, shared by everyone on Sentworth',
  personDailyUploads: 'Uploads a day for each person',
  types: 'Picture types',
  reel: 'Reel',
  story: 'Story',
};

// Where one network means something else by a key.
const OWN_LABELS = {
  telegram: { gapMs: 'Gap between messages in a channel' },
  discord: { gapMs: 'Gap between messages in a channel' },
};
// Telegram and Discord post to a channel, where a second part is a second message, not a comment.
const CHANNELS = new Set(['telegram', 'discord']);

const split = (key) => key.replace(/([A-Z])/g, ' $1').toLowerCase();
const label = (key, id) => OWN_LABELS[id]?.[key] ?? LABELS[key] ?? split(key).replace(/^./, (c) => c.toUpperCase());

function size(bytes) {
  const mb = bytes / 1024 ** 2;
  if (mb < 1) return `${Math.round(bytes / 1024)} KB`;
  return mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${+mb.toFixed(1)} MB`;
}
function span(ms) {
  if (ms === 3_600_000) return '1 hour';
  if (ms >= 3_600_000) return `${+(ms / 3_600_000).toFixed(1)} hours`;
  if (ms >= 120_000) return `${+(ms / 60_000).toFixed(1)} minutes`;
  return `${+(ms / 1000).toFixed(1)} seconds`;
}
function value(key, v) {
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'number') {
    if (/Ms$/.test(key)) return span(v);
    if (/Bytes$/.test(key) || key === 'bytes') {
      return /^(descriptionBytes|textBytes)$/.test(key) ? `${v} bytes` : size(v);
    }
  }
  return String(v);
}
function lines(object, indent = '', id = '') {
  return Object.entries(object).flatMap(([key, v]) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? [`${indent}- ${label(key, id)}:`, ...lines(v, `${indent}  `, id)]
      : [`${indent}- ${label(key, id)}: ${value(key, v)}`],
  );
}

const REPLIES = {
  thread: 'Later parts of a thread go as replies, one after another.',
  first_comment: 'The second part goes as a first comment; later parts are not sent.',
  none: 'One part only: no thread and no first comment.',
};

const networks = Object.entries(rules)
  .map(([id, n]) => {
    const replies = CHANNELS.has(id) ? 'The second part goes as a second message in the channel; later parts are not sent.' : REPLIES[n.replies];
    const out = [`### ${n.name} (\`${id}\`)`, '', `- ${replies}`];
    if (id === 'discord') out.push('- @everyone and @here go out as plain words and ping no one.');
    if (n.partGapMs) out.push(`- Gap between parts: ${span(n.partGapMs)}.`);
    if (n.accountGapMs) out.push(`- This network's accounts for one post go ${span(n.accountGapMs)} apart.`);
    if (n.lateNote) out.push(`- ${n.lateNote}`);
    return [...out, ...lines(n.rules, '', id)].join('\n');
  })
  .join('\n\n');

const text = read('scripts/skill-template.md')
  .replaceAll('{{version}}', version)
  .replace('<!-- RULES -->', rulesBlock)
  .replace('<!-- NETWORKS -->', networks);

const files = new Map([['skills/sentworth/SKILL.md', text]]);
for (const { file } of JSON.parse(read('data/connector-skills.json'))) {
  files.set(file.replace('plugins/sentworth-social-media-scheduler/', 'hermes/'), read(file));
}

const current = (file) => {
  try {
    return read(file);
  } catch {
    return null;
  }
};
if (process.argv.includes('--check')) {
  const old = [...files].filter(([file, wanted]) => current(file) !== wanted).map(([file]) => file);
  const copies = existsSync(join(root, 'hermes/skills')) ? readdirSync(join(root, 'hermes/skills'), { recursive: true, withFileTypes: true }) : [];
  for (const entry of copies.filter((e) => !e.isDirectory())) {
    const file = relative(root, join(entry.parentPath, entry.name)).split(sep).join('/');
    if (!files.has(file)) old.push(file);
  }
  if (old.length) {
    console.error(`Out of date: ${old.join(', ')}. Run \`pnpm generate\`.`);
    process.exit(1);
  }
  console.log('The skills are current.');
} else {
  rmSync(join(root, 'hermes/skills'), { recursive: true, force: true });
  for (const [file, wanted] of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), wanted);
  }
  console.log(`Wrote ${files.size} skills`);
}
