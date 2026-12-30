# Working on First Ad

An Agent Skill made of Markdown and one Node.js script. There is no build step. This file is for people and agents editing the repository. To use the skill, read `SKILL.md`.

## Commands

```sh
node --test tests/*.test.mjs
node scripts/ad_check.mjs --help
```

## Rules

- Never weaken the safety section in `SKILL.md`. The human approves every dollar, and the agent never publishes or spends.
- No npm dependencies, network calls, telemetry or remote assets. The script reads its arguments and prints.
- No client names, private data or text copied from private repositories.
- `SKILL.md` must make sense alone, because many people paste only that file into a chat.
- Keep the frontmatter description under 160 characters, on one line, without a colon followed by a space.
- The decision table appears in `SKILL.md` and `references/postmortem-template.md`. Change both.
- The formulas appear in `SKILL.md` and `scripts/ad_check.mjs`. Change both.
- Verify platform facts against the platform's own help pages. If you only have a secondary source, say so in the text. Update the "checked" dates.
- A new outside link needs its site added to the list in `tests/skill.test.mjs`.
- Pin GitHub Actions to full commit SHAs. Keep the final job named `CI gate`.

## Voice

Plain, warm and a little dry. Write for someone who has never bought an ad. Explain jargon on first use and promise nothing. Always spell it Concepción, with the accent, except in URLs and file names.
