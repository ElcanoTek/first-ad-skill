# First Ad

Your first $50 to $200 of advertising, spent on purpose.

Ad platforms make it very easy to start and rather hard to notice you are wasting money. First Ad is a free set of instructions for your AI assistant. It helps you run one small test on Meta, Google Search, Reddit, TikTok, Pinterest or Etsy, then decide what to do next. No marketing background needed.

It is part of [Concepción](https://concepcion.ai), a guide from napkin sketch to paying customer.

## What it does

1. Checks whether you should run ads yet. Sometimes the answer is no.
2. Helps you pick **one** channel.
3. Sets a budget, a daily cap and a point where you stop.
4. Drafts three truly different ads.
5. Walks you through the default settings to turn off before launch.
6. Reads the results after 7 days: kill it, fix the hook, or keep going.

**You stay in charge.** The instructions tell your assistant never to launch an ad or spend money. You approve the account, the budget and every ad, and you press the button. Instructions are not a lock, though, so set a spending limit in your ad account too.

It cannot promise sales. Only test with money you can afford to lose.

## Use it in a chat app

The simplest way works in **Claude** and **ChatGPT**, with nothing to install:

1. Open [SKILL.md](SKILL.md) and copy all of it, or download it and attach it to a new chat.
2. For more detail, attach the three files in the `references` folder too.
3. Send this:

> Follow the attached First Ad guide. I sell [what] for [price] and I'm thinking about ads. Start with step 1 and ask me a few questions at a time.

To keep it around, add the files to a Project.

**Installing it in Claude:** Claude can also store it as a skill. Download this repository as a ZIP, unzip it, rename the folder to `first-ad`, and zip that folder again. Then follow [Claude's instructions for uploading a skill](https://support.claude.com/en/articles/12512180-using-skills-in-claude).

## Install it in a coding agent

Run the line for your agent, then start a new session.

| Agent | Command |
| --- | --- |
| Claude Code | `git clone https://github.com/ElcanoTek/first-ad-skill ~/.claude/skills/first-ad` |
| Codex, Antigravity, Crush, OpenClaw | `git clone https://github.com/ElcanoTek/first-ad-skill ~/.agents/skills/first-ad` |
| Hermes | `git clone https://github.com/ElcanoTek/first-ad-skill ~/.hermes/skills/first-ad` |

Then ask: "Use the first-ad skill. Should I run ads for my shop yet?"

Keep the folder name `first-ad`, because some agents require it to match the skill's name. To update, run `git pull` inside that folder. Using something else? Any agent that can read files can follow `SKILL.md`.

## The calculator

This is optional and needs [Node.js](https://github.com/nodejs/node) 20 or newer. It has no dependencies and sends nothing anywhere.

```sh
node scripts/ad_check.mjs calc --price 40 --unit-cost 12 --fee-rate 5% --budget 100 --cpc 0.80 --conv-rate 2%
```

It tells you the most you can pay for a customer, roughly what your budget buys, and whether your margin is too thin for ads. In this example, it is.

It also makes tracking links, so you can tell which ad brought each visitor:

```sh
node scripts/ad_check.mjs utm --url https://example.com/mug --source instagram --medium paid-social --campaign first-test --content problem
```

## What's inside

- [SKILL.md](SKILL.md): the guide your assistant follows
- [references/channel-picker.md](references/channel-picker.md): where to advertise, and when not to
- [references/guardrails.md](references/guardrails.md): settings to turn off, and budget rules
- [references/postmortem-template.md](references/postmortem-template.md): the 7-day review

Platform details were checked in December 2026. Ad platforms change often, so trust the screen in front of you over this page, and please open an issue when something moves.

## License

[MIT](LICENSE). Not affiliated with any ad platform. General information, not financial or legal advice.
