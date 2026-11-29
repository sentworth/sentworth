// Exit codes a program can branch on.
export const EXIT = {
  ok: 0,
  refused: 1,
  usage: 2,
  key: 3,
  slowDown: 4,
  unreachable: 5,
  notConfirmed: 6,
} as const;

export class CliError extends Error {
  constructor(
    message: string,
    readonly exit: number,
    // What Sentworth answered, kept so `--json` can print it as it came.
    readonly body?: unknown,
  ) {
    super(message);
  }
}

// One wording for where a key is made, as the site's own page names it.
export const KEY_HELP =
  'In Sentworth, open Assistants and programs, choose Skill and command line, and press Make a key.';

export const usage = (message: string) => new CliError(message, EXIT.usage);
