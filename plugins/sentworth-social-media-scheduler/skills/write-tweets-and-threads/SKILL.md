---
name: write-tweets-and-threads
description: Write and schedule tweets and threads for X (Twitter), Threads and Bluesky through Sentworth, each part fitted to the network's length. Use when the person wants to write or schedule a tweet, a series of tweets or a thread, or to turn an article, a video, a transcript or notes into a thread.
---

# Write tweets and threads

Hand posts in the way the `schedule-social-posts` skill says. This skill is about the writing.

1. Call `list_accounts`, then `network_rules` for the network: how long a part may be, how many parts, how many pictures.
2. Write the way the person writes. If they gave no sample, call `list_posts` and read a few of their own recent posts there.
3. For a thread, let the first part stand on its own and say what the reader gets. One idea a part. End with the point or a question, not a summary.
4. Keep every fact, name and figure as the person gave it. Do not add any.
5. Use normal letters only. Sentworth refuses bold, italic or script Unicode letters on X.
6. Count each part against the limit before you show it, and show the parts numbered, with the account and the time.
7. Hand a thread in as one post with several parts, never as separate posts. Several single tweets are separate posts: leave at least the network's gap between them.

On networks other than X, Threads and Bluesky a second part may become a first comment or be left out. `network_rules` says which: for those, offer one longer post instead.
