import {
  type MediaArg,
  checkNetwork,
  checkPostId,
  isUuid,
  many,
  MADE_BY,
  oneOf,
  readPostFlags,
  readUpdateFlags,
  STATES,
  TABS,
  type PostFlags,
  type UpdateFlags,
} from './args.js';
import { type Client, unwrap } from './client.js';
import { EXIT, usage } from './errors.js';
import {
  type Info,
  infoFrom,
  needsInfoList,
  needsInfoPost,
  NO_INFO,
  printAccounts,
  printBoards,
  printCancelled,
  printList,
  printPost,
  printResults,
  printRules,
  printChanged,
  printSaved,
  printUpload,
  // Exit 6 is for a send not confirmed; do_not_hand_over_again alone may be a line that waits by itself.
  unconfirmed as notConfirmed,
} from './output.js';
import { checkFile, uploadFile } from './upload.js';

export type Context = {
  client: Client;
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
  json: boolean;
  print: (text: string) => void;
};

const show = (ctx: Context, data: unknown, words: string) =>
  ctx.print(ctx.json ? JSON.stringify(data, null, 2) : words);

// The account list gives the person's zone and each account's name; a post's words still print without it.
async function lookUp(ctx: Context, needed: boolean): Promise<Info> {
  if (ctx.json || !needed) return NO_INFO;
  try {
    return infoFrom(unwrap(await ctx.client.GET('/v1/accounts')));
  } catch {
    return NO_INFO;
  }
}

export async function accounts(ctx: Context) {
  const data = unwrap(await ctx.client.GET('/v1/accounts'));
  show(ctx, data, printAccounts(data));
  return EXIT.ok;
}

// A name or handle works where an id does; the list says which account it means.
async function accountIds(ctx: Context, given: string[]) {
  if (given.every(isUuid)) return given;
  const { accounts: all } = unwrap(await ctx.client.GET('/v1/accounts'));
  return given.map((one) => {
    if (isUuid(one)) return one;
    const wanted = one.toLowerCase().replace(/^@/, '');
    const found = all.filter(
      (a) => a.name.toLowerCase() === wanted || a.name.toLowerCase().replace(/^@/, '') === wanted,
    );
    if (found.length !== 1)
      throw usage(
        found.length
          ? `“${one}” matches more than one account. Use an id from “sentworth accounts”.`
          : `No account is called “${one}”. See “sentworth accounts”.`,
      );
    return (found[0] as (typeof all)[number]).id;
  });
}

export async function boards(ctx: Context, account: string | undefined) {
  if (!account) throw usage('Name a Pinterest account: sentworth boards <id or name>.');
  const [account_id = account] = await accountIds(ctx, [account]);
  const data = unwrap(
    await ctx.client.GET('/v1/accounts/{account_id}/boards', { params: { path: { account_id } } }),
  );
  show(ctx, data, printBoards(data));
  return EXIT.ok;
}

// A group nobody can post to is a mistake in the command, like an account that does not exist: exit 2 before anything is sent.
async function checkGroup(ctx: Context, name: string) {
  const { accounts: all, groups } = unwrap(await ctx.client.GET('/v1/accounts'));
  const connected = new Set(all.map((a) => a.id));
  const found = groups.some(
    (g) => g.name.toLowerCase() === name.toLowerCase() && g.account_ids.some((id) => connected.has(id)),
  );
  if (found) return;
  const usable = groups.filter((g) => g.account_ids.some((id) => connected.has(id))).map((g) => g.name);
  throw usage(
    `There is no group "${name}" with connected accounts. ${usable.length ? `Your groups: ${usable.join(', ')}.` : 'You have no groups with connected accounts.'}`,
  );
}

// A second part is a first comment on some networks and a reply in a thread on others, so the flag is refused where it would make a thread.
async function checkFirstComment(ctx: Context, where: { accountIds?: string[]; networks: string[]; group?: string }) {
  const { accounts: all, groups } = unwrap(await ctx.client.GET('/v1/accounts'));
  const inGroup = new Set(
    groups.filter((g) => g.name.toLowerCase() === where.group?.toLowerCase()).flatMap((g) => g.account_ids),
  );
  const networks = new Set<string>(where.networks);
  for (const a of all) if (where.accountIds?.includes(a.id) || inGroup.has(a.id)) networks.add(a.network);
  const other: string[] = [];
  for (const network of networks) {
    const rules = unwrap(
      await ctx.client.GET('/v1/networks/{network}/rules', { params: { path: { network: network as never } } }),
    );
    if (rules.networks.some((one) => one.replies !== 'first_comment')) other.push(network);
  }
  if (other.length)
    throw usage(
      `--first-comment only works where a second part is a first comment, which ${other.join(', ')} ${other.length === 1 ? 'is' : 'are'} not (see “sentworth rules <network>”). Leave ${other.length === 1 ? 'it' : 'them'} out, or give the words as --part.`,
    );
}

// A network's own choices belong to each of its accounts in the post, so the accounts are looked up first.
async function networkChoices(
  ctx: Context,
  { youtubePrivacy, pinterest }: Pick<ReturnType<typeof readPostFlags>, 'youtubePrivacy' | 'pinterest'>,
  where: { accountIds?: string[]; networks: string[]; group?: string },
) {
  if (!youtubePrivacy && !pinterest) return undefined;
  const { accounts: all, groups } = unwrap(await ctx.client.GET('/v1/accounts'));
  const inGroup = new Set(
    groups.filter((g) => g.name.toLowerCase() === where.group?.toLowerCase()).flatMap((g) => g.account_ids),
  );
  const inPost = (network: string) =>
    all.filter(
      (a) =>
        a.network === network &&
        (where.accountIds?.includes(a.id) || where.networks.includes(network) || inGroup.has(a.id)),
    );
  const channels = youtubePrivacy ? inPost('youtube') : [];
  if (youtubePrivacy && !channels.length) throw usage('--youtube-privacy needs a YouTube account in the post.');
  const pinners = pinterest ? inPost('pinterest') : [];
  if (pinterest && !pinners.length) throw usage('The --pinterest flags need a Pinterest account in the post.');
  return [
    ...channels.map((a) => ({ account_id: a.id, youtube: { privacy: youtubePrivacy } })),
    ...pinners.map((a) => ({ account_id: a.id, pinterest })),
  ];
}

type MediaRef = string | { media_id: string; alt_text: string } | { url: string; alt_text?: string };

// Each file as /v1 takes it, with the description given for its place.
// On a change, "" takes a file's description away (left out, it keeps it); on a new post it means none.
async function mediaIds(ctx: Context, media: MediaArg[], alts: string[], removesAlt = false) {
  const out: MediaRef[] = [];
  for (const [i, one] of media.entries()) {
    const alt = alts[i];
    const said = alt !== undefined && (alt !== '' || removesAlt);
    if (one.kind === 'url') out.push({ url: one.url, ...(said ? { alt_text: alt } : {}) });
    else {
      const id = one.kind === 'id' ? one.id : await uploadFile(ctx, one.path);
      out.push(said ? { media_id: id, alt_text: alt } : id);
    }
  }
  return out;
}

export async function post(ctx: Context, flags: PostFlags) {
  const read = readPostFlags(flags);
  for (const one of read.media) if (one.kind === 'file') await checkFile(one.path);
  const account_ids = read.accounts.length ? await accountIds(ctx, read.accounts) : undefined;
  if (read.group) await checkGroup(ctx, read.group);
  const choices = await networkChoices(ctx, read, {
    accountIds: account_ids,
    networks: read.networks,
    group: read.group,
  });
  if (read.firstComment !== undefined)
    await checkFirstComment(ctx, { accountIds: account_ids, networks: read.networks, group: read.group });
  const media = await mediaIds(ctx, read.media, read.alts);
  const parts = read.firstComment !== undefined ? [read.text ?? '', read.firstComment] : read.parts;
  const words = parts.length
    ? {
        parts: parts.map((text, i) => ({
          text,
          ...(i === 0 && media.length ? { media } : {}),
        })),
      }
    : { text: read.text, ...(media.length ? { media } : {}) };
  const saved = unwrap(
    await ctx.client.POST('/v1/posts', {
      body: {
        ...words,
        ...(account_ids ? { account_ids } : {}),
        ...(read.networks.length ? { networks: read.networks as never } : {}),
        ...(read.group ? { group: read.group } : {}),
        ...(choices ? { choices } : {}),
        ...read.time,
        ...(read.madeWithAi ? { made_with_ai: true } : {}),
        ...(read.noSignature ? { leave_signatures_off: true } : {}),
        reference: read.reference,
      },
    }),
  );
  const info = await lookUp(ctx, needsInfoPost(saved.post));
  show(ctx, { reference: read.reference, ...saved }, printSaved(saved, read.reference, read.fresh, info));
  return notConfirmed(saved.post) ? EXIT.notConfirmed : EXIT.ok;
}

// A change sends the words and files together, so what it does not name is read from the post and handed back as it was.
export async function update(ctx: Context, id: string | undefined, flags: UpdateFlags) {
  if (!id) throw usage('Give the post’s id: sentworth update <id> …');
  checkPostId(id);
  const read = readUpdateFlags(flags);
  for (const one of read.media) if (one.kind === 'file') await checkFile(one.path);
  const named = read.accounts.length > 0 || read.networks.length > 0 || Boolean(read.group);
  const changesBody = read.text !== undefined || read.parts.length > 0 || read.media.length > 0;
  const was =
    changesBody || ((read.youtubePrivacy || read.pinterest) && !named)
      ? unwrap(await ctx.client.GET('/v1/posts/{id}', { params: { path: { id } } }))
      : undefined;
  const account_ids = read.accounts.length ? await accountIds(ctx, read.accounts) : undefined;
  if (read.group) await checkGroup(ctx, read.group);
  const choices = await networkChoices(ctx, read, {
    accountIds: account_ids ?? (named ? undefined : was?.accounts),
    networks: read.networks,
    group: read.group,
  });
  let words: Record<string, unknown> = {};
  if (changesBody) {
    const before = was?.parts ?? [];
    const fresh = read.media.length ? await mediaIds(ctx, read.media, read.alts, true) : undefined;
    const media = (at: number) => (at === 0 && fresh ? fresh : (before[at]?.media ?? []));
    const texts = read.parts.length ? read.parts : read.text !== undefined ? [read.text] : before.map((one) => one.text);
    const given = texts.map((text, at) => ({ text, media: media(at) }));
    words =
      given.length === 1
        ? { text: given[0]?.text, ...(given[0]?.media.length ? { media: given[0].media } : {}) }
        : { parts: given.map((one) => ({ text: one.text, ...(one.media.length ? { media: one.media } : {}) })) };
  }
  const saved = unwrap(
    await ctx.client.PATCH('/v1/posts/{id}', {
      params: { path: { id } },
      body: {
        ...words,
        ...(account_ids ? { account_ids } : {}),
        ...(read.networks.length ? { networks: read.networks as never } : {}),
        ...(read.group ? { group: read.group } : {}),
        ...(choices ? { choices } : {}),
        ...read.time,
        ...(read.madeWithAi ? { made_with_ai: true } : {}),
        ...(read.noSignature ? { leave_signatures_off: true } : {}),
      } as never,
    }),
  );
  const info = await lookUp(ctx, needsInfoPost(saved.post));
  show(ctx, saved, printChanged(saved, info));
  return notConfirmed(saved.post) ? EXIT.notConfirmed : EXIT.ok;
}

export async function get(ctx: Context, id: string | undefined) {
  if (!id) throw usage('Give the post’s id: sentworth get <id>.');
  checkPostId(id);
  const found = unwrap(await ctx.client.GET('/v1/posts/{id}', { params: { path: { id } } }));
  show(ctx, found, printPost(found, await lookUp(ctx, needsInfoPost(found))));
  return notConfirmed(found) ? EXIT.notConfirmed : EXIT.ok;
}

export type ListFlags = {
  tab?: string;
  state?: unknown;
  network?: unknown;
  'made-by'?: unknown;
  words?: string;
  from?: string;
  to?: string;
  limit?: string;
  offset?: string;
};

const number = (name: string, value: string | undefined, least: number, most?: number) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (value.trim() === '' || !Number.isInteger(n) || n < least || (most !== undefined && n > most))
    throw usage(`--${name} must be a whole number from ${String(least)}${most === undefined ? ' up' : ` to ${String(most)}`}.`);
  return n;
};

export async function list(ctx: Context, flags: ListFlags) {
  const state = many(flags.state).map((one) => oneOf('a state', one, STATES));
  const network = many(flags.network).map(checkNetwork);
  const madeBy = many(flags['made-by']).map((one) => oneOf('a kind of maker', one, MADE_BY));
  const tab = flags.tab ? oneOf('a tab', flags.tab, TABS) : undefined;
  const limit = number('limit', flags.limit, 1, 100);
  const offset = number('offset', flags.offset, 0);
  const data = unwrap(
    await ctx.client.GET('/v1/posts', {
      params: {
        query: {
          ...(tab ? { tab: tab as never } : {}),
          ...(state.length ? { state: state as never } : {}),
          ...(network.length ? { network: network as never } : {}),
          ...(madeBy.length ? { made_by: madeBy as never } : {}),
          ...(flags.words ? { words: flags.words } : {}),
          ...(flags.from ? { from: flags.from } : {}),
          ...(flags.to ? { to: flags.to } : {}),
          limit,
          offset,
        },
      },
    }),
  );
  show(ctx, data, printList(data, await lookUp(ctx, needsInfoList(data))));
  return EXIT.ok;
}

export type ResultFlags = { network?: unknown; account?: unknown; limit?: string };

export async function results(ctx: Context, flags: ResultFlags) {
  const network = many(flags.network).map(checkNetwork);
  const given = many(flags.account);
  const account_id = given.length ? await accountIds(ctx, given) : [];
  const limit = number('limit', flags.limit, 1, 50);
  const data = unwrap(
    await ctx.client.GET('/v1/results', {
      params: {
        query: {
          ...(network.length ? { network: network as never } : {}),
          ...(account_id.length ? { account_id } : {}),
          limit,
        },
      },
    }),
  );
  show(ctx, data, printResults(data, await lookUp(ctx, data.results.length > 0)));
  return EXIT.ok;
}

export async function upload(ctx: Context, file: string | undefined) {
  if (!file) {
    const link = unwrap(await ctx.client.POST('/v1/uploads'));
    show(ctx, link, printUpload(link));
    return EXIT.ok;
  }
  const mediaId = await uploadFile(ctx, file);
  show(ctx, { media_id: mediaId }, `Uploaded and checked. Use it in a post: --picture ${mediaId}`);
  return EXIT.ok;
}

export async function rules(ctx: Context, network: string | undefined) {
  if (!network) throw usage('Name a network: sentworth rules <network>.');
  const wanted = checkNetwork(network);
  const data = unwrap(
    await ctx.client.GET('/v1/networks/{network}/rules', {
      params: { path: { network: wanted as never } },
    }),
  );
  show(ctx, data, printRules(data));
  return EXIT.ok;
}

export async function cancel(ctx: Context, id: string | undefined) {
  if (!id) throw usage('Give the post’s id: sentworth cancel <id>.');
  checkPostId(id);
  const answer = await ctx.client.DELETE('/v1/posts/{id}', { params: { path: { id } } });
  // Sentworth answers a second cancel as done, so a retry after a lost answer does not stop a script.
  const done = unwrap(answer);
  show(ctx, done, printCancelled(id, done));
  return EXIT.ok;
}

