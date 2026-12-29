---
name: cross-post-everywhere
description: Cross-post one post, picture or video to several social media accounts at once through Sentworth, such as a video to TikTok, Instagram Reels, YouTube Shorts and Facebook, or one update to LinkedIn, X (Twitter), Threads, Bluesky, Telegram and Discord. Use when the person wants the same post on more than one network, says "post this everywhere", or wants to repost or repurpose something for other networks.
---

# Cross-post to several networks

Hand the post in the way the `schedule-social-posts` skill says. This skill is about making one post fit every network.

1. Call `list_accounts`. "Everywhere" means the accounts the person has connected: name them and leave out the ones that need reconnecting, saying so.
2. Call `network_rules` for each network the post goes to, and check the text, the pictures and the length and size of a video against each one.
3. A video or picture the person added to this chat goes through `upload_files`, when that tool is there. For any other with no public link, call `create_upload_link`, give the person the page, and call it again once they say the file is in, to get its media id. One upload serves every network.
4. Use one `create_post` that names all the accounts. Give an account its own words only where the shared text does not fit or reads wrong there: a shorter text for X, no hashtags where they look out of place. A YouTube title goes in that account's YouTube choices, not in its text. One post takes one X account: if the person has more, ask which one.
5. Before you hand it in, show the person which accounts get it, when, and the words that differ.
6. If a network cannot take the post, say which one and why, and offer the change that would make it fit. Post to the others only if the person agrees.
7. Afterwards read the `warnings`. Several TikTok accounts go 10 minutes apart, and an account that posted a short while ago may need a later time. Tell the person, and do not hand the post in again.
