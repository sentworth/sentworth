---
name: sentworth
description: Schedule, draft, look up and cancel social posts (X, Instagram, TikTok, Facebook, Threads, YouTube, LinkedIn, Bluesky, Telegram and Discord channels) through Sentworth with the `sentworth` command-line tool. Use when the person asks to post, schedule or draft something to their social accounts, to post a thread, to attach pictures or a video, to check how a post went, or to ask how their posts did (views, likes and comments).
---

# Sentworth

Sentworth hands posts to the social accounts a person connected. You use it with the `sentworth` command (`npx sentworth@{{version}}`) and the person's key. You never connect accounts, approve posts or touch billing: the person does that in Sentworth.

## Set up

1. The person makes a key in Sentworth: they open Assistants and programs, choose Skill and command line, and press Make a key. Then they run `npx sentworth@{{version}}` once in their own terminal to paste it. It is saved for every later command. `SENTWORTH_KEY` or `--key` also work. Never ask the person to paste the key to you, and never print or store it yourself.
2. Nothing else to install (Node 22 or newer): run `npx sentworth@{{version}} <command>`. The address is `https://sentworth.com`; `SENTWORTH_URL` or `--url` changes it, and it must be `https` (only `localhost` and `127.0.0.1` may use `http`): any other address is refused before a call, so the key never travels unencrypted.
3. Check it works with `npx sentworth@{{version}} accounts`. "No key" means the person hasn't run `npx sentworth@{{version}}` yet.

Keep the `@{{version}}` on every command: this skill and that release of the tool were made together, and a pinned version can't change under you.

## Commands

Every command takes `--json` for a program to read, and `--key` / `--url`.

- `sentworth accounts` lists the accounts (ids, network, state, groups, usual times), the person's time zone and the time now. Run it first. Its "Plan:" line says the person's plan in one sentence (no plan yet with the trial's terms, a trial and when it ends, paused, a card to fix, ended), with any posts waiting or failed lately; pass it on when it matters to what they asked (`plan.state` and `plan.says` with `--json`). "Connect links" gives one link per network the person can add, and one to reconnect each account that needs it: give the person the link for the network they want (`connect_links` with `--json`). With nothing connected, or once the plan has ended, it prints the person's next step and its link (to start their plan; its words say whether a free trial is left): pass both on. A post handed in before then may be saved, not sent (see `post`), and it lists those posts under "Saved, not sent", each with its networks and its link (`saved_posts` with `--json`). A network it says can't be connected yet is in review: tell the person its note, offer the networks that work now, and don't post there. Times in every answer print as the clock in the person's time zone; `--json` keeps the exact instant.
- `sentworth post` hands in a post.
  - Words: `--text "…"`, or a thread with `--part "one" --part "two"` (in order).
  - Where: `--account <id or name>`, `--network <x|instagram|…>`, `--group <name>`, each repeatable.
  - Pictures or video: `--picture <file path | https address | media id>`, repeatable for a carousel; they go with the first part. A file path is uploaded for you.
  - A picture's description (alt text): `--alt "<words>"`, once for each `--picture` in the same order, up to 1,000 characters; `--alt ""` skips one. It goes to X, LinkedIn, Bluesky, Instagram, Facebook Pages and Threads; the others take none. Write one when the person describes the picture or asks for alt text.
  - When: exactly one of `--at "2026-11-20T09:30"` (with `--time-zone` if not the person's), `--next-usual-time`, `--now` or `--draft`. With none or more than one the command refuses.
  - `--reference <text>`: if the command fails or times out, run it again with the same reference and one post is made, not two. When you give none, a fresh one is made and printed.
  - `--made-with-ai`: only when the person says the post is made with AI.
  - `--youtube-privacy <public|unlisted|private>`: who can watch a YouTube video. Left out, it is public. Give it only when the person says unlisted or private.
  - `--no-signature`: leave the person's own signature off this post. Give it only when the person asks. `--first-comment "words"` (with `--text`) puts a first comment under the post on the networks where a second part is one (see the rules); it is refused, before anything is sent, where a second part would be a thread.
  - With no plan, or no account on a network the post names, Sentworth either refuses the post with words to pass on, or keeps it, not sent: then the answer starts "Saved, not sent", then gives Sentworth's words and one link. Pass both on: the person opens the link and presses "Post it now". Nothing went out and it has no time yet (a time you gave is not kept, and a warning says so), so never say it is scheduled, and never hand that post over again (`saved_not_sent` and `next_step` with `--json`). A refusal that starts "Not posted" and ends "Kept as post <id>" kept the post too (exit 1): the person has no plan yet, so pass its words and its link on, and don't hand the post over again (`details.post_id` and `details.next_step` with `--json`); handing the same words in again within 15 minutes only gives the same post back. Any other failure that ends "Kept as post <id>" saved the post too, though Sentworth could not read it back just then: `sentworth get <id>` a minute later shows it, and never hand it over again. Any other failure that ends "Kept as post <id>" saved the post too, though Sentworth could not read it back just then: `sentworth get <id>` a minute later shows it, and never hand it over again.
  - YouTube: we raised it to 3 uploads per person a day, from 1. A fourth video on the same day goes on the person's next day with room, so it may go out later than asked; a warning says when ("YouTube goes out …"), and you tell the person. Its line in `get` says why, its day, and that it goes out by itself: never cancel it or hand it in again because it is later than asked, even once its time has passed. None is refused for the wait.
  - Every network keeps each account clear of its spam rules: one account takes a set number of posts in any 24 hours (X 15, a thread counting once; TikTok 10; Instagram and Facebook 10; Threads and Bluesky 20; Pinterest 25; LinkedIn 3; Telegram 50), and never the same words again within 7 days (X 3 days; numbers don't count as a change; Telegram and Discord have no such rule). Either is refused with words to pass on, so change the words or the time. A post due too soon after the account's last one (Bluesky and Pinterest 10 minutes, Threads 15, X 20, Instagram and Facebook 30, TikTok, YouTube and LinkedIn 60) goes out that long after it, by itself. When a network warns an account about spam, that account's posts on that network don't go out for 24 hours (each ends paused, with the reason), and when X locks an account its X posts wait until Sentworth has looked. X refuses a post written in fancy Unicode letters (𝐛𝐨𝐥𝐝, 𝑖𝑡𝑎𝑙𝑖𝑐, 𝓈𝒸𝓇𝒾𝓅𝓉 and the like) as spam: write it in normal letters. `sentworth rules <network>` gives the figures.
- `sentworth update <id>` changes a post or draft that has not started sending. Give only what changes; the rest stays. It takes the flags of `post` that change a post: the words (`--text` or `--part`), `--picture` (replaces the files; `--alt ""` takes a description away), where it goes (`--account`, `--network`, `--group`, replacing the accounts), when (at most one of `--at`, `--next-usual-time`, `--now`, `--draft`), `--made-with-ai`, `--no-signature` and `--youtube-privacy`. Changing only the words keeps the files, and changing only the files keeps the words. It has no `--reference`. With nothing to change it refuses.
- `sentworth get <id>` shows a post's state and each account's result, with its views, likes and comments once they were read. Each account's line is one sentence to pass on: live with its link, waiting to go out with its time, going out now, did not go out with a short reason and the post's link, sent and not confirmed ("Don’t hand it in again"), waiting and going out by itself ("It waits and goes out by itself. Don’t hand it over again."; `do_not_hand_over_again` is true for both with `--json`, and only the first exits 6), or waiting for the person's yes with where they give it (`lines[].says` with `--json`). An arrival that is not public says so: "in the account’s inbox on the network" is a TikTok draft the person still finishes and publishes in TikTok, and "only the account’s owner can see it" is a private post (`arrived_as` with `--json`: `live`, `in_inbox` or `only_you`). A cancelled post says who cancelled it and when: the person, an assistant or a program by its key name (`cancelled_by` with `--json`, null when no one did, as for a repeat's turn whose time passed while it waited for a yes). A post saved, not sent says so, with the networks it asked for and the link where the person presses "Post it now" (`saved_not_sent`, `wanted_networks` and `next_step` with `--json`). `post`, `update` and `get` print a `Warning:` line for each thing that will not go out as written; tell the person.
- `sentworth list` lists posts, newest first (`--tab`, `--state`, `--network`, `--made-by`, `--words`, `--from`, `--to`, `--limit`, `--offset`), with the same numbers. `--state will_not_go_out` also lists the posts that were cancelled, which no other list shows. A post saved, not sent shows its networks and its link.
- `sentworth results` answers "how did my posts do": the posts that arrived in the last 30 days, newest first, each account with its views, likes and comments (and saves and link clicks, where a network counts them) and when they were read (`--network`, `--account`, `--limit` up to 50; 10 when left out). Instagram, Facebook, Threads, YouTube and Bluesky give numbers; X, TikTok, LinkedIn, Telegram and Discord give none, and the line says so. The first read is about an hour after a post arrives. Numbers older than 30 minutes are read again when you ask: when the answer says so, ask once more a minute later, not sooner.
- `sentworth upload <file>` uploads a picture or video (png, jpg, gif, webp, mp4, mov; a picture up to 50 MB) and prints its media id. With no file it prints the person's drop link: anyone with that link can add files, so keep it private.
- `sentworth rules <network>` prints one network's rules. With `--json` each answer has `limits` (every figure under a plain name that says its unit: `_seconds`, `_bytes`, `_characters`) beside the older `rules`, and `gap_between_parts_seconds`, `posts_per_day` and `gap_between_accounts_seconds` beside the older `*_ms` fields; read the plain ones.
- `sentworth cancel <id>` cancels a post that has not started sending, the person's own included; cancelling one that is already cancelled is done too (exit 0). The answer says what stops, including every later turn of a repeat (`says` with `--json`).

A refusal says what went wrong, whether anything was kept ("Nothing was saved.", "Nothing was changed.", or "Kept as post <id>": then don't hand it over again) and one next step, with its link when there is one: do that step or pass it on. A refusal prints every reason on its own line (for example "x, @sentworth: 301 of 280. Shorten it." or, in a thread, "Part 2 is 501 of 280. Shorten it."): fix the post from those words and hand it in again. With `--json` a failure prints Sentworth's error body as JSON on stdout (`details.problems` lists the reasons). Input that cannot be right (an unknown network, tab or state, a group with no connected accounts, an id that is not a post id or a post that is not there ("This post is not here."), an empty or unsupported file, an unknown command) is refused on this computer before any call, with one plain line and exit 2.

Exit codes: 0 done, 1 refused (the words say why), 2 wrong arguments, 3 key not accepted, 4 slow down (the tool already waited and tried once more when Sentworth asked for 5 seconds or less; if you still get it, wait the seconds it says), 5 could not reach Sentworth, 6 a post is "Sent, not confirmed".

## Rules you follow

<!-- RULES -->

## Example

A two-part thread to two accounts at 9:30 in the person's time zone:

```
npx sentworth@{{version}} accounts
npx sentworth@{{version}} post --part "We shipped the new editor." --part "Here is what changed:" \
  --account @sentworth_x --account sentworth.bsky.social --at "2026-11-20T09:30"
npx sentworth@{{version}} get <id from the answer>
```

## Each network's rules

Read these before you write for a network. They are generated from Sentworth's own rules; `sentworth rules <network>` prints the same live.

<!-- NETWORKS -->
