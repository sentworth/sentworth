---
name: plan-content-calendar
description: Plan a social media calendar with the person and schedule it through Sentworth, a week or a month of posts for Instagram, TikTok, LinkedIn, X (Twitter), YouTube, Facebook, Threads, Bluesky, Telegram and Discord. Use when the person asks for a content calendar, a content plan, a posting schedule, a week of posts, posts for a launch, or help as their social media manager.
---

# Plan a content calendar

Hand posts in the way the `schedule-social-posts` skill says. This skill is about what goes on the calendar.

1. Call `list_accounts` for the connected accounts, their usual times, the time zone and the time now. If it gives a `next_step`, tell the person its words and link before you plan.
2. Call `list_posts` for what is already planned in those days, as `schedule-social-posts` says under "Planning a week". Plan around it.
3. Ask only what you cannot tell from the conversation: what the posts are for, what the person has to share (notes, links, pictures, dates) and how often they want to post. If they gave notes, start from those and ask nothing.
4. Call `network_rules` for each network in the plan. Keep to its gap between posts and its posts a day.
5. Show the calendar as a table before anything is scheduled: day, time in the person's zone, accounts, the text, and the picture or video it needs. Mix the kinds of post: something useful, something from behind the scenes, a question, an offer.
6. Use only facts the person gave you. Never make up a customer, a figure, a quote or a date.
7. Change it until they agree, then schedule one post at a time. When a post still needs its picture or video, get the file first, with `upload_files` when it is in this chat and that tool is there, else with `create_upload_link`, then schedule it for its time. A draft keeps no day or time and never goes out by itself, so use one only if the person asks, and say so.

A month is planned the same way, a week at a time: agree on the first week and schedule it, then go on.
