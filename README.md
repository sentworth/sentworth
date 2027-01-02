# Sentworth for assistants and programs

[Sentworth](https://sentworth.com/?utm_source=sentworth-readme&utm_medium=package&utm_content=readme) schedules posts to the social accounts you connected: X, Instagram, TikTok, Facebook, Threads, YouTube, LinkedIn, Bluesky, Pinterest, and channels on Telegram and Discord. This repository has what lets an assistant or a program hand posts to it:

- `npx sentworth`, a small command-line tool (this package on npm);
- `skills/sentworth/SKILL.md`, a skill that teaches an assistant the tool and each network's rules;
- the marketplace file for Claude Code (`.claude-plugin/marketplace.json`), the plugin for Cursor and Grok (`.cursor-plugin/` and `mcp.json`), and the Codex line, for the assistant address `https://sentworth.com/mcp`;
- `plugins/sentworth-social-media-scheduler/`, the plugin for Claude's directory and for Claude Code: the connector and six skills, with nothing to install and no key. The Cursor and Grok plugin uses the same six skills.
- `hermes/`, the plugin for Hermes Agent: the same connector and six skills, also with no key.

Nothing here connects accounts, approves posts or touches billing: you do that in Sentworth.

![Claude hands a post to Sentworth, and the Posts list shows it as scheduled](https://sentworth.com/films/as-claude-r4-poster.jpg)

## Add it to your assistant

- **ChatGPT:** open [Sentworth in ChatGPT’s store](https://chatgpt.com/plugins/plugin_asdk_app_6afb50b05a78819185e0b62c623e760b), add it and press Allow.
- **Claude, on the web and in the apps:** open [Sentworth in Claude’s directory](https://claude.ai/directory/sentworth), add it and press Allow.
- **Claude Code:** run these two lines, then press Allow.

  ```sh
  claude mcp add --transport http --scope user sentworth https://sentworth.com/mcp
  claude mcp login sentworth
  ```

- **Any other assistant that takes an address:** give it https://sentworth.com/mcp, sign in and press Allow.

None of these needs a key. The command line below is for programs and for agents with a terminal, and it needs one.

## The command line

You need a key. In Sentworth, open Assistants and programs, choose Skill and command line, and press Make a key. Then run the tool once and paste it:

```sh
npx sentworth
```

It checks the key, saves it to `~/.config/sentworth/config.json` (readable by you only) and copies the skill into Hermes (`~/.hermes/skills`) and OpenClaw (`~/.openclaw/skills`) when they are installed. `npx sentworth setup --key <key>` does the same without asking. Run it again with a key already saved and it says whether that key still works; paste a new one to replace it, or press Return to keep it. `SENTWORTH_KEY` or `--key` override the saved key.

```sh
npx sentworth accounts
```

`SENTWORTH_URL` or `--url` changes the address (default `https://sentworth.com`). The key goes with every call, so the address must be `https`; only `localhost` and `127.0.0.1` may use `http`, and anything else is refused before a call is made (exit 2). Node 22 or newer: an older Node gets one line saying so.

```sh
# Who can I post to, and when are my usual times?
npx sentworth accounts

# A two-part thread to two accounts, at 9:30 in your time zone
npx sentworth post --part "We shipped the new editor." --part "Here is what changed:" \
  --account @sentworth --network bluesky --at 2026-11-20T09:30

# One post with a picture (a file path, an https address or a media id), at your next usual time
npx sentworth post --text "New screenshots" --picture ./shot.png --network x --next-usual-time

# The same with a description of the picture (alt text), for people who can't see it
npx sentworth post --text "New screenshots" --picture ./shot.png --alt "The calendar with a week of posts" --network x --next-usual-time

# A draft, to look at in Sentworth first
npx sentworth post --text "Not yet" --network linkedin --draft

# Change a scheduled post or a draft: give only what changes
npx sentworth update <id> --text "Better words" --at 2026-11-21T09:30
npx sentworth update <id> --no-signature

# What happened to it
npx sentworth get <id>
npx sentworth list --state did_not_arrive --network x
npx sentworth list --state will_not_go_out   # cancelled posts too
npx sentworth rules instagram
npx sentworth upload ./clip.mp4   # png, jpg, gif, webp, mp4 or mov
npx sentworth upload              # the drop page: anyone with its link can add files, so keep it private
npx sentworth cancel <id>

# How did my posts do: views, likes, comments (saves and link clicks where a network counts them) of the last 30 days
npx sentworth results
npx sentworth results --network youtube --limit 20

# A YouTube video only people with the link can watch
npx sentworth post --text "Preview for the team" --picture ./clip.mp4 --network youtube --youtube-privacy unlisted --now

# A pin: list the account's boards, then name one, with a title and a link
npx sentworth boards <account id or name>
npx sentworth post --text "Blue glaze, fired twice" --picture ./bowl.jpg --network pinterest \
  --pinterest-board <board id> --pinterest-title "Blue bowl" --pinterest-link https://example.com/bowl --next-usual-time
```

`--no-signature` leaves your own signature off a post. `--first-comment "words"` (with `--text`) puts a first comment under the post where a second part is one (`npx sentworth rules instagram`), and is refused where it would make a thread. `update` takes the same flags as `post` except `--reference`, and the time is optional; changing only the words keeps the files, and `--picture` replaces them.

Say where it goes with `--account` (an id or a name), `--network` or `--group`, and when with exactly one of `--at <time>`, `--next-usual-time`, `--now` or `--draft`. With none, or more than one, the tool refuses and sends nothing.

**Pinterest.** A pin needs a picture or a video. Without `--pinterest-board` it goes to the account's default board, which you pick under Accounts in Sentworth. With no `--pinterest` flag at all, the first line of the words is its title; with a board or a link but no `--pinterest-title`, it has none. On `update`, a flag you leave out stays as it was, and `--pinterest-title ""` or `--pinterest-link ""` takes it away.

**Retrying.** Every `post` carries a reference. Give `--reference <text>` and run the same command again after a failure: one post is made, not two, and the second answer says "Already handed in". With no `--reference` a fresh one is made and printed, so you can reuse it.

**Where it arrived.** Follow the warnings printed by `post`, `update` and `get`. A TikTok inbox delivery is a draft. Finish it in TikTok. Check the audience of each part in `arrived_as` before describing a post as public. A private or unlisted YouTube video has its own status.

**Saved, not sent.** With no plan (none yet, or one that ended), or no account on a network the post names, Sentworth may keep the post instead of refusing it (some people still get the refusal while this is tried out). When kept, the tool says "Saved, not sent", then Sentworth's words and one link, where the person presses "Post it now" (exit 0; `saved_not_sent` and `next_step` with `--json`). A time given with it is not kept: a warning says so. Nothing went out, so don't hand that post over again. `get` and `list` show such a post with the networks it asked for and its link, and `accounts` lists every one of them (`saved_posts` with `--json`), along with the person's next step and its link.

**Checking a publication.** An unconfirmed post may already be live. Exit 6 means a confirmation is missing. Check the original before taking any action. A partial thread or a delayed destination can also set `do_not_hand_over_again`. Follow the instructions for each account and avoid repeating the whole post.

**Waiting for TikTok.** When TikTok isn't publishing videos at a post's time, the video waits and Sentworth sends it by itself, up to 48 hours after its time. `get` says so under that account, with the latest time it can still go out (`waiting_for` and `goes_out_by` with `--json`); after that it stops and stays saved. Don't hand it over again. `update` and `cancel` still work on it, and when the post is out on another account already, `cancel` stops only the waiting video (`only_waiting_videos` with `--json`).

**Kept as post.** Any failure that ends "Kept as post <id>" saved the post (`details.post_id` with `--json`), even when Sentworth could not read it back just then: look it up with `get <id>` a minute later, and don't hand it over again.

**Posting held.** When your first payment fails, posting may be held a few days later until it is paid; `accounts` says when. While it is held, a post with a time or `--now` is refused with the billing link and nothing is saved, `--draft` still saves, and scheduled posts are kept but don't go out.

When a network would refuse a post, the tool prints every reason (each problem's line) and exits 1, so the post can be fixed. Wrong input (a network, tab, state, group or id that does not exist, a post that is not there ("This post is not here."), a number out of range, an empty or unsupported file, a picture over 50 MB, an unknown command, an address that is not `https`) is checked on your computer before any call: one plain line and exit 2. Times print as the clock in your own time zone, such as `Sat 20 Mar 2027, 10:00 (Tbilisi time)`. If Sentworth says "slow down" and asks for 5 seconds or less, the tool waits and tries once more by itself.

`--json` prints JSON for a program: the answer on success and, when a call fails, Sentworth's error body on stdout (times stay as exact instants). Exit codes: 0 done, 1 refused, 2 wrong arguments, 3 key not accepted, 4 slow down, 5 could not reach Sentworth, 6 a post is "Sent, not confirmed".

The calls are typed from [`openapi.json`](openapi.json), the same document Sentworth serves at `https://sentworth.com/openapi.json`.

## Assistants

Assistants that sign in (Claude Code, Cursor, Codex) need no key: you press Allow once in Sentworth.

### Claude Code

```
/plugin marketplace add sentworth/sentworth
/plugin install sentworth@sentworth
```

The plugin brings the connector to `https://sentworth.com/mcp` and the same six skills as the one in Claude’s directory, with nothing to install and no key. Run `/mcp`, choose sentworth and sign in. Or only the connector: `claude mcp add --scope user --transport http sentworth https://sentworth.com/mcp`.

To use only the skill and a key (no connector), copy `skills/sentworth` to `~/.claude/skills/sentworth` and run `npx sentworth` once to save the key.

### Cursor

Put this in your project as `.cursor/mcp.json`, or merge its `sentworth` entry into `~/.cursor/mcp.json`, then sign in when Cursor asks:

```json
{ "mcpServers": { "sentworth": { "url": "https://sentworth.com/mcp" } } }
```

### Codex

```sh
codex mcp add sentworth --url https://sentworth.com/mcp
codex mcp login sentworth
```

### Hermes

```sh
hermes plugins install sentworth/sentworth/hermes --enable
hermes mcp login sentworth
```

The plugin brings the connector and six skills, and Hermes asks you before each call unless you have turned its approvals off. What it can do: [`hermes/README.md`](hermes/README.md).

## Developing

```sh
pnpm install
pnpm generate    # types from openapi.json, skills/sentworth/SKILL.md and hermes/skills
pnpm check-types && pnpm test && pnpm build
```

`SKILL.md` is generated: the rules come from Sentworth's instructions to assistants and each network's rules, copied into `data/`. Edit `scripts/skill-template.md` or refresh `data/` and `openapi.json` from Sentworth, then run `pnpm generate`. `hermes/skills` holds copies of the skills in `plugins/sentworth-social-media-scheduler/skills`, so never edit them there. `pnpm check-skill` fails when either is out of date.

Releasing: bump `version` in `package.json` and `.claude-plugin/plugin.json`, tag `vX.Y.Z` and push the tag. The publish job runs `npm publish --provenance` through npm's trusted publishing, with no token. The first version was published by hand.

MIT licensed.
