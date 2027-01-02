# Sentworth for Hermes Agent

Ask [Hermes Agent](https://hermesagent.com) for a post, and [Sentworth](https://sentworth.com/?utm_source=hermes-plugin&utm_medium=store) sends it to the social accounts you connected, at the time you choose: X (Twitter), Instagram, TikTok, YouTube, LinkedIn, Facebook Pages, Threads, Bluesky, Pinterest, Telegram channels and Discord channels.

You need a Sentworth account, which is a paid service. You connect your social accounts there, not in Hermes.

## Install

```sh
hermes plugins install sentworth/sentworth/hermes --enable
hermes mcp login sentworth
```

The second command opens Sentworth in your browser, where you sign in and press Allow. Then start a new Hermes session.

## Try

- "Which social accounts are connected to Sentworth?"
- "Post this to X, LinkedIn and Threads tomorrow at 9."
- "Plan and schedule a week of posts from these notes."
- "Turn this article into a thread and schedule it for tomorrow."
- "Why didn't yesterday's post go out?"
- "How did last week's posts do?"

## What is in it

- The address of Sentworth's MCP server, `https://sentworth.com/mcp`.
- Six skills: `schedule-social-posts`, `plan-content-calendar`, `cross-post-everywhere`, `write-tweets-and-threads`, `post-analytics` and `set-up-sentworth`.

It is configuration and Markdown only. It runs no code, reads no files, stores no credentials and sends no telemetry. Hermes keeps the sign-in.

## What the tools can do

Every call goes to Sentworth's server at `sentworth.com` and acts on the Sentworth account you sign in with. The server provides the tool list, so it can change without an update to this plugin. The tools can:

- **Publish:** put posts, threads, pictures and videos on your connected social accounts, right away or at a time you choose. Posts go out publicly.
- **Change and cancel:** change or cancel any of your posts that has not started sending, the ones you wrote yourself in Sentworth included. They can't take down a post that is already out.
- **Read:** your connected accounts, a Pinterest account's boards, your posts and their results, views, likes and comments where a network gives them, and each network's rules.
- **Take files:** make a page where you drop a picture or video for a post. For 24 hours anyone who has the page's link can see, add and remove files on it, so keep it private.

They can't connect social accounts, change your plan or make payments.

## Before anything runs

The plugin marks Sentworth as `untrusted`, so Hermes asks you before each Sentworth tool call: once, for the session, or always. Where nobody can answer, such as a cron job, Hermes refuses a call you have not already allowed. If you turn Hermes's approvals off, it asks nothing and refuses nothing.

In Sentworth you can also turn on "Approve before posting" for an account. Then nothing an assistant hands in goes out there until you have said yes in Sentworth.

To disconnect, press Cut off on Sentworth's Assistants page.

## Help

Write to support@sentworth.com or read [sentworth.com/help](https://sentworth.com/help). [Privacy](https://sentworth.com/privacy) · [Terms](https://sentworth.com/terms)
