---
name: post-analytics
description: Check whether scheduled social media posts went out and how they did, through Sentworth. Gives the live links, the reason a post failed, and likes, comments and views on Instagram, Facebook, Threads and YouTube, and likes and comments on Bluesky. Use when the person asks "did my post go out", "why did it fail", "how did my posts do", for post analytics, a weekly report, or what to post more of.
---

# Post analytics

Reading only. Do not change, cancel or schedule anything unless the person asks.

## Did it go out?

1. Call `list_posts` for the days the person means, then `get_post` for the ones they ask about.
2. For each account give the live link, or the reason it did not go out in the same words, and the one next step the answer gives.
3. "Sent, not confirmed" may already be live. Ask the person to look at the network, and never hand it in again.

## How did they do?

1. Call `list_results` with `limit` 50, the most it gives; left out, it gives 10. If 50 come back, ask again for one network at a time, and say so if a network still fills 50. It covers posts from the last 30 days, with when the numbers were read. If it says older numbers are being read again, ask once more a minute later.
2. X, TikTok, LinkedIn, Telegram and Discord give no numbers, and Bluesky counts no views. Say so once instead of showing zeros.
3. For a report, give one short table for each network: the post's first words, the day, views, likes and comments. Then say what the best posts there have in common.
4. Compare posts on the same network only. With fewer than five posts on a network, say it is too early to tell.
5. Name the post and the figure behind every suggestion. Never promise that a change will bring more views.

Offer to schedule more like the best one, and wait for a yes.
