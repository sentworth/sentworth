---
name: schedule-social-posts
description: Write, schedule and publish social media posts and threads to the person's own X (Twitter), Instagram, TikTok, YouTube, LinkedIn, Facebook Page, Threads and Bluesky accounts and Telegram and Discord channels through Sentworth, plan a week of posts, and see how posts did. Use when the person asks to post, schedule, queue, cross-post, draft, move, cancel or check a social media post, asks for their content calendar, or asks for views, likes or comments.
---

# Schedule social posts with Sentworth

Sentworth sends posts to the social accounts the person connected in their Sentworth account, at the time they choose.

## Before writing

1. Call `list_accounts` first. Use its account ids, the person's time zone and the time now. Never guess an account or a time zone.
2. If the person names a network they have not connected, say so and tell them to connect it under Accounts in Sentworth. Do not post elsewhere instead.
3. If `list_accounts` gives a `next_step`, tell the person its words and give them its link before writing anything long.
4. When the text is long or has pictures or video, call `network_rules` for each network first, and fit the post to its limits (length, parts, pictures, video).
5. Write X posts in normal letters. Sentworth refuses bold, italic or script Unicode letters there.

## Handing in a post

- Use `create_post` with exactly one of: a time with its zone, `next_usual_time`, `now`, or `draft`.
- A thread is one post with several parts.
- The same post for several networks is one `create_post` that names all the accounts. Give an account its own words only when its network needs them.
- When the person added a picture or video to this chat, and `create_post` and `update_post` take `files` or another Sentworth tool takes files from the chat, hand it over there. Do not ask them to upload it again.
- If a picture or video is needed and it came neither that way nor with a public link, call `create_upload_link`, give them the page, and call it again once they say the file is in, to get the media ids. Give each picture a short description as `alt_text`.
- Do not add the person's signature; Sentworth adds their own. Send `leave_signatures_off` only when the person asks for a post without it.
- Pass a `reference` so a retry returns the first answer instead of posting twice.

## Planning a week

1. Call `list_accounts` for the usual times and `list_posts` for what is already scheduled that week (`state` `scheduled`, `waiting_for_yes` and `reconnect`, with `from`, `to` and `limit` 100; while the answer has a `next_offset`, call again with it as `offset`), so nothing lands on the same slot. A post whose `word` comes back as `reconnect` missed its time on an account that needs reconnecting, so it holds no slot; one still waiting on such an account comes back as `scheduled`.
2. Show the whole plan first: day, time in the person's zone, accounts and text of each post. Change it until they agree.
3. Then hand in one post at a time, each with its own `reference`. If one is refused, say which and why, and carry on with the rest.
4. Do not repeat the same words on one account; networks treat repeats as spam and Sentworth refuses them.

## Reading the answer

- Show the person what was scheduled: the accounts, the time in their time zone and the text.
- Read `warnings` and tell the person each one. They say what will not go out as written, such as a second part a network drops or a video that goes on a later day.
- `saved_not_sent` means the post is kept but not scheduled. Say so plainly, never "scheduled", and give the person the link in its `next_step`, where they press "Post it now".
- An error that gives a `post_id` also kept the post. Look it up with `get_post`. Never hand it in again.
- An account with "Approve before posting" on waits for the person's yes in Sentworth. Tell them.

## After handing in

- `get_post` and `list_posts` show each account's result: the live link, or a plain reason it did not go out. Pass the reason on in the same words.
- A cancelled post is left out of every list but one: when the person asks about a post you can't find, call `list_posts` with `state` `will_not_go_out` before saying it isn't there.
- Ask at most once a minute.
- A post marked `do_not_hand_over_again` ("Sent, not confirmed") may already be live. Never hand it in again.
- A late TikTok video is not lost. When a line has `waiting_for: "tiktok"`, TikTok hasn't taken it yet, and Sentworth sends it by itself. `goes_out_by` is the latest it can still go out: after that it stops and stays saved. Don't hand it in again. `update_post` and `cancel_post` still work on it. When the post's other accounts are out already, `cancel_post` cancels only the waiting video. Cancel it before the person posts it another way.
- `update_post` and `cancel_post` work only while a post has not started sending. Say which post you mean before you cancel it.
- A scheduled post can't go back to being a draft, so never ask `update_post` for that. When the person wants it, read the post with `get_post`, save all of it as a new post with `draft` (words, files with their descriptions, accounts, `choices`, `own_texts`, `made_with_ai`), then cancel the scheduled one.

## How posts did

- `list_results` gives views, likes and comments for posts from the last 30 days, with when the numbers were read.
- X, TikTok, LinkedIn, Telegram and Discord give no numbers. Say so instead of showing zeros.
- Compare posts on the same network only, and name the post and the figure behind anything you suggest.
