import { Command, CommanderError } from 'commander';

import { unknownCommand } from './args.js';
import { checkAddress, makeClient, reaching, settingsFrom, unwrap } from './client.js';
import * as run from './commands.js';
import { CliError, EXIT, KEY_HELP } from './errors.js';
import { askHidden, configPath, installSkill, readSaved, runSetup, save } from './setup.js';

const collect = (value: string, before: string[] = []) => [...before, value];

type Common = { key?: string; url?: string; json?: boolean };

// Plain words on stdout, problems on stderr, and an exit code a program can branch on.
async function go(common: Common, work: (ctx: run.Context) => Promise<number>) {
  try {
    const settings = settingsFrom(common, process.env, await readSaved());
    process.exitCode = await reaching(settings.url, () =>
      work({
        client: makeClient(settings),
        baseUrl: settings.url,
        json: Boolean(common.json),
        print: (text) => console.log(text),
      }),
    );
  } catch (error) {
    report(error, Boolean(common.json));
  }
}

// A program that asked for JSON gets Sentworth's own error body on stdout; everyone else gets the words on stderr.
function report(error: unknown, json: boolean) {
  if (json && error instanceof CliError && error.body !== undefined) console.log(JSON.stringify(error.body, null, 2));
  else console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = error instanceof CliError ? error.exit : EXIT.refused;
}

const withCommon = (command: Command) =>
  command
    .option('--key <key>', 'your key (or set SENTWORTH_KEY)')
    .option('--url <address>', 'Sentworth’s address (or set SENTWORTH_URL; default https://sentworth.com)')
    .option('--json', 'print JSON for a program to read');

const program = new Command('sentworth')
  .description('Schedule posts to your social accounts through Sentworth.')
  .version('0.14.0')
  .addHelpText(
    'after',
    `
Key: run \`npx sentworth\` once and paste it, or give SENTWORTH_KEY or --key.
${KEY_HELP}
Exit codes: 0 done, 1 refused, 2 wrong arguments, 3 key not accepted, 4 slow down,
5 could not reach Sentworth, 6 a post is "Sent, not confirmed" (don’t hand it over again).`,
  )
  .showHelpAfterError()
  .exitOverride();

// The key is checked with the same call `accounts` makes, without printing the list.
const accountCount = (key: string, url: string) =>
  reaching(url, async () =>
    unwrap(await makeClient({ key, url: checkAddress(url) }).GET('/v1/accounts')).accounts.length,
  );

program
  .command('setup', { isDefault: true })
  .description('Save your key and give the skill to Hermes and OpenClaw (what `npx sentworth` alone does)')
  .argument('[unknown...]')
  .option('--key <key>', 'the key, instead of pasting it')
  .option('--url <address>', 'Sentworth’s address (default https://sentworth.com)')
  .action(async (unknown: string[], options: Common) => {
    try {
      if (unknown.length)
        throw unknownCommand(
          unknown[0] ?? '',
          program.commands.map((one) => one.name()),
        );
      const path = configPath();
      await runSetup({
        path,
        saved: await readSaved(path),
        options,
        tty: Boolean(process.stdin.isTTY),
        say: (text) => console.log(text),
        ask: askHidden,
        check: accountCount,
        store: save,
        install: installSkill,
      });
    } catch (error) {
      report(error, false);
    }
  });

withCommon(program.command('accounts').description('List accounts, groups, usual times and your time zone')).action(
  (options: Common) => go(options, (ctx) => run.accounts(ctx)),
);

withCommon(
  program
    .command('boards')
    .description('List a Pinterest account’s boards and their ids, for --pinterest-board')
    .argument('<account>', 'the Pinterest account’s id or name'),
).action((account: string, options: Common) => go(options, (ctx) => run.boards(ctx, account)));

withCommon(
  program
    .command('post')
    .description('Hand in a post or a thread; say where to and exactly one of --at, --next-usual-time, --now, --draft')
    .option('--text <words>', 'the words of a single post')
    .option('--part <words>', 'one part of a thread; give it more than once, in order', collect)
    .option('--picture <file|https address|media id>', 'a picture or video; more than once for a carousel; goes with the first part', collect)
    .option('--alt <words>', 'a description (alt text) of the --picture in the same place, up to 1,000 characters; "" skips one', collect)
    .option('--account <id|name>', 'an account; more than once for several', collect)
    .option('--network <network>', 'every account on this network; more than once for several', collect)
    .option('--group <name>', 'a group of accounts')
    .option('--at <time>', 'a time: 2026-11-20T09:30 (in your time zone) or with an offset')
    .option('--time-zone <zone>', 'the zone for --at, such as Asia/Tbilisi')
    .option('--next-usual-time', 'the next of your usual times')
    .option('--now', 'send now')
    .option('--draft', 'save as a draft')
    .option('--first-comment <words>', 'a first comment under the post, on the networks where a second part is one (see rules)')
    .option('--reference <text>', 'reuse it to retry safely; one is made and printed when you give none')
    .option('--made-with-ai', 'mark it "made with AI" on the networks that have the label')
    .option('--youtube-privacy <who>', 'who can watch a YouTube video: public (the default), unlisted or private')
    .option('--pinterest-board <id>', 'the Pinterest board the pin goes on (see boards); left out, the account’s default board')
    .option('--pinterest-title <words>', 'the pin’s title, up to 100 characters; with no --pinterest flag at all, the first line of the words')
    .option('--pinterest-link <address>', 'where the pin leads')
    .option('--no-signature', 'leave your signature off this post'),
).action((options: Common & Record<string, unknown>) =>
  go(options, (ctx) =>
    run.post(ctx, {
      ...options,
      'first-comment': options.firstComment as string | undefined,
      'next-usual-time': options.nextUsualTime === true,
      'time-zone': options.timeZone as string | undefined,
      'made-with-ai': options.madeWithAi === true,
      'youtube-privacy': options.youtubePrivacy as string | undefined,
      'pinterest-board': options.pinterestBoard as string | undefined,
      'pinterest-title': options.pinterestTitle as string | undefined,
      'pinterest-link': options.pinterestLink as string | undefined,
      'no-signature': options.signature === false,
    }),
  ),
);

withCommon(
  program
    .command('update')
    .description('Change a post or draft that has not gone out: give only what changes; the rest stays')
    .argument('<id>', 'the post’s id')
    .option('--text <words>', 'new words for a single post')
    .option('--part <words>', 'new words, one part of a thread; give it more than once, in order', collect)
    .option('--picture <file|https address|media id>', 'the pictures or videos, replacing the ones it has; more than once for a carousel; goes with the first part', collect)
    .option('--alt <words>', 'a description (alt text) of the --picture in the same place, up to 1,000 characters; "" takes a description away', collect)
    .option('--account <id|name>', 'the accounts it goes to, replacing the ones it has; more than once for several', collect)
    .option('--network <network>', 'every account on this network; more than once for several', collect)
    .option('--group <name>', 'a group of accounts')
    .option('--at <time>', 'a new time: 2026-11-20T09:30 (in your time zone) or with an offset')
    .option('--time-zone <zone>', 'the zone for --at, such as Asia/Tbilisi')
    .option('--next-usual-time', 'the next of your usual times')
    .option('--now', 'send now')
    .option('--draft', 'turn it into a draft')
    .option('--made-with-ai', 'mark it "made with AI" on the networks that have the label')
    .option('--youtube-privacy <who>', 'who can watch a YouTube video: public, unlisted or private')
    .option('--pinterest-board <id>', 'the Pinterest board the pin goes on (see boards); left out, it stays')
    .option('--pinterest-title <words>', 'the pin’s title; "" takes it away')
    .option('--pinterest-link <address>', 'where the pin leads; "" takes the link away')
    .option('--no-signature', 'leave your signature off this post'),
).action((id: string, options: Common & Record<string, unknown>) =>
  go(options, (ctx) =>
    run.update(ctx, id, {
      ...options,
      'next-usual-time': options.nextUsualTime === true,
      'time-zone': options.timeZone as string | undefined,
      'made-with-ai': options.madeWithAi === true,
      'youtube-privacy': options.youtubePrivacy as string | undefined,
      'pinterest-board': options.pinterestBoard as string | undefined,
      'pinterest-title': options.pinterestTitle as string | undefined,
      'pinterest-link': options.pinterestLink as string | undefined,
      'no-signature': options.signature === false,
    }),
  ),
);

withCommon(program.command('get').description('Look up a post').argument('<id>', 'the post’s id')).action(
  (id: string, options: Common) => go(options, (ctx) => run.get(ctx, id)),
);

withCommon(
  program
    .command('list')
    .description('List posts, newest first')
    .option('--tab <tab>', 'all, drafts, attention or sent')
    .option('--state <state>', 'scheduled, arrived, did_not_arrive, not_confirmed, will_not_go_out (cancelled posts too), ...; more than once', collect)
    .option('--network <network>', 'only this network; more than once', collect)
    .option('--made-by <who>', 'person, assistant or program; more than once', collect)
    .option('--words <words>', 'words in the text')
    .option('--from <day>', 'first day')
    .option('--to <day>', 'last day')
    .option('--limit <n>', 'posts a page (1 to 100)')
    .option('--offset <n>', 'where the page starts'),
).action((options: Common & Record<string, unknown>) =>
  go(options, (ctx) => run.list(ctx, { ...options, 'made-by': options.madeBy })),
);

withCommon(
  program
    .command('results')
    .description('Views, likes and comments (and saves and link clicks, where a network counts them) of the posts that arrived in the last 30 days, newest first')
    .option('--network <network>', 'only this network; more than once', collect)
    .option('--account <id|name>', 'only this account; more than once', collect)
    .option('--limit <n>', 'how many posts (1 to 50; 10 when left out)'),
).action((options: Common & Record<string, unknown>) =>
  go(options, (ctx) =>
    run.results(ctx, {
      network: options.network,
      account: options.account,
      limit: options.limit as string | undefined,
    }),
  ),
);

withCommon(
  program
    .command('upload')
    .description('Upload a picture or video and print its media id; with no file, show the drop page and what is on it')
    .argument('[file]', 'a picture or video'),
).action((file: string | undefined, options: Common) => go(options, (ctx) => run.upload(ctx, file)));

withCommon(
  program
    .command('rules')
    .description('Print a network’s rules: lengths, files, replies, gaps, daily posts')
    .argument('<network>', 'x, instagram, tiktok, facebook, threads, youtube, linkedin, bluesky, telegram, pinterest or discord'),
).action((network: string, options: Common) => go(options, (ctx) => run.rules(ctx, network)));

withCommon(
  program.command('cancel').description('Cancel a post that has not gone out').argument('<id>', 'the post’s id'),
).action((id: string, options: Common) => go(options, (ctx) => run.cancel(ctx, id)));

try {
  await program.parseAsync();
} catch (error) {
  if (error instanceof CommanderError) {
    process.exitCode = error.exitCode === 0 ? 0 : EXIT.usage;
  } else throw error;
}
