---
name: set-up-sentworth
description: Show the person what is ready in Sentworth right after they add it, their connected social accounts, the next scheduled posts and three things to ask. Use once after installing, or when the person asks what Sentworth can do or how to start. It only reads and changes nothing.
---

# Set up Sentworth

A short first look. Read only: never call `create_post`, `update_post`, `cancel_post` or `create_upload_link` here.

1. Call `list_accounts`.
2. If it gives a `next_step`, tell the person its words, give them its link, and stop there.
3. Otherwise list the connected accounts, one line each, with the network and the name. Say which need reconnecting, under Accounts in Sentworth. Name the time zone.
4. Call `list_posts` with `state` `scheduled`, `waiting_for_yes` and `reconnect`, and `limit` 100. While the answer has a `next_offset`, call again with it as `offset`. Keep the posts whose `word` comes back as `scheduled`, or as `waiting_for_yes` with a time still ahead; the others already missed their time. The list is newest made first, not next to go, so sort it by time. Show the next three with their day, time and first words, and say which wait for the person's yes or, by their account's state in `list_accounts`, for a reconnect. If there are none, say nothing is scheduled yet.
5. End with three things the person can ask, using networks they have connected, for example:
   - "Plan and schedule a week of posts from these notes."
   - "Post this to X and LinkedIn tomorrow at 9."
   - "How did last week's posts do?"

Keep the whole answer under 150 words. Schedule nothing until the person asks.
