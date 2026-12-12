import createClient from 'openapi-fetch';

import type { paths } from './api.js';
import { CliError, EXIT, KEY_HELP, usage } from './errors.js';

export const DEFAULT_URL = 'https://sentworth.com';

export type Settings = { key: string; url: string };

// The key rides on every call, so only an encrypted address is taken; a program on this computer may use http.
export function checkAddress(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw usage(`“${url}” is not a web address. Use https://sentworth.com or leave --url out.`);
  }
  const here = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && here)) return url;
  throw usage(
    `Your key would travel unencrypted to ${url}, so nothing was sent. Use an https address (only localhost and 127.0.0.1 may use http).`,
  );
}

// A flag wins over the environment, which wins over what `npx sentworth` saved.
export function settingsFrom(
  flags: { key?: string; url?: string },
  env: Record<string, string | undefined> = process.env,
  saved: { key?: string; url?: string } = {},
): Settings {
  const key = (flags.key ?? env.SENTWORTH_KEY ?? saved.key ?? '').trim();
  if (!key)
    throw new CliError(
      `No key. ${KEY_HELP} Then run \`npx sentworth\` and paste it, or give it as SENTWORTH_KEY or --key.`,
      EXIT.key,
    );
  const url = checkAddress(
    (flags.url ?? env.SENTWORTH_URL ?? saved.url ?? DEFAULT_URL).trim().replace(/\/+$/, ''),
  );
  return { key, url };
}

// A list goes as repeated plain keys (state=a&state=b), the way /openapi.json describes it.
export function querySerializer(query: Record<string, unknown>) {
  const out = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value))
      value.forEach((one) => out.append(name, String(one)));
    else out.append(name, String(value));
  }
  return out.toString();
}

const SHORT_WAIT_S = 5;

// A "slow down" that asks for up to 5 seconds is waited out once, so two commands side by side both finish.
export function retryingOnce(
  base: typeof globalThis.fetch,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): typeof globalThis.fetch {
  return async (input, init) => {
    const again = input instanceof Request ? input.clone() : null;
    const first = await base(input, init);
    if (first.status !== 429 || !again) return first;
    const wait = Number(first.headers.get('retry-after'));
    if (!Number.isFinite(wait) || wait < 0 || wait > SHORT_WAIT_S) return first;
    await sleep(wait * 1000);
    return base(again);
  };
}

export function makeClient(
  { key, url }: Settings,
  fetch?: typeof globalThis.fetch,
  sleep?: (ms: number) => Promise<void>,
) {
  return createClient<paths>({
    baseUrl: url,
    headers: { authorization: `Bearer ${key}` },
    querySerializer,
    fetch: retryingOnce(fetch ?? ((...args) => globalThis.fetch(...args)), sleep),
  });
}
export type Client = ReturnType<typeof makeClient>;

type Answer<T> = { data?: T; error?: unknown; response: Response };

type Problem = { level?: unknown; message?: unknown };
type ErrorBody = { message?: unknown; code?: unknown; details?: { problems?: unknown; post_id?: unknown } };

// Sentworth's words name its JSON field; this tool's flag does the same job.
const forThisTool = (words: string) => words.replace('set leave_signatures_off', 'use --no-signature');

// Every reason a network refused a post, one line each, so whoever wrote the post can fix it.
function problemLines(body: ErrorBody): string[] {
  const problems = body.details?.problems;
  if (!Array.isArray(problems)) return [];
  return (problems as Problem[])
    .filter((p) => typeof p.message === 'string')
    .map((p) => `  ${p.level === 'warn' ? 'Warning: ' : ''}${forThisTool(String(p.message))}`);
}

// Turns a refused or failed answer into words and an exit code; a good answer's data comes back typed.
export function unwrap<T>(answer: Answer<T>): T {
  if (answer.data !== undefined && !answer.error) return answer.data;
  const status = answer.response.status;
  const body = (
    answer.error && typeof answer.error === 'object' ? answer.error : {}
  ) as ErrorBody;
  const said = typeof body.message === 'string' ? body.message : '';
  // Sentworth always names an error's code; an answer without one came from somewhere else (429 aside: a proxy's own slow-down).
  if (typeof body.code !== 'string' && status < 500 && status !== 429)
    throw new CliError('That address is not Sentworth. Check --url or SENTWORTH_URL.', EXIT.usage);
  // A post that is not there, or not this key's: the same plain words, and a wrong id is a wrong argument.
  if (status === 404 && body.code === 'not_found')
    throw new CliError(said || 'There is nothing at this address.', EXIT.usage, answer.error);
  if (status === 401 || status === 403)
    throw new CliError(
      said || `This key was not accepted. Check it, or make a new one. ${KEY_HELP}`,
      EXIT.key,
      answer.error,
    );
  if (status === 429) {
    const wait = Number(answer.response.headers.get('retry-after'));
    const words =
      said && /again in/i.test(said)
        ? said
        : `${said || 'Too many asks.'}${Number.isFinite(wait) && wait > 0 ? ` Try again in ${String(wait)} second${wait === 1 ? '' : 's'}.` : ''}`;
    throw new CliError(words, EXIT.slowDown, answer.error);
  }
  const lines = problemLines(body);
  // "Not posted" with the post kept (no plan yet): the post is saved, so it must not be handed in again.
  const kept = body.details?.post_id;
  if (typeof kept === 'string') lines.push(`Kept as post ${kept}: don’t hand it over again.`);
  throw new CliError(
    [said ? forThisTool(said) : `Sentworth answered ${String(status)} and did not say why.`, ...lines].join('\n'),
    status >= 500 ? EXIT.unreachable : EXIT.refused,
    answer.error,
  );
}

// A call that never got an answer: the address is wrong or there is no connection.
export async function reaching<T>(url: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError(
      `Could not reach ${url}. Check the address and the connection, then try again.`,
      EXIT.unreachable,
    );
  }
}
