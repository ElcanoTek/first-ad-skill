import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildUtmUrl, calcAdTest, runCli } from '../scripts/ad_check.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts/ad_check.mjs');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (['.git', 'node_modules'].includes(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [relative(ROOT, path).split(sep).join('/')];
  });
}
const FILES = walk(ROOT);
const DOCS = FILES.filter((f) => f.endsWith('.md'));
const SKILL = read('SKILL.md');

function frontmatter(source) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
  assert.ok(match, 'SKILL.md must start with frontmatter');
  return Object.fromEntries(match[1].split('\n').map((line) => {
    const pair = /^([a-z-]+): (\S.*)$/.exec(line);
    assert.ok(pair, `not a simple "key: value" line: ${line}`);
    return [pair[1], pair[2]];
  }));
}

describe('SKILL.md', () => {
  const meta = frontmatter(SKILL);

  test('frontmatter is portable across agents', () => {
    assert.equal(meta.name, 'first-ad');
    assert.equal(meta.license, 'MIT');
    // The shared spec allows 1024 characters. OpenClaw asks for under 160.
    assert.ok(meta.description.length < 160, `description is ${meta.description.length} characters`);
    assert.match(meta.description, /Use when/);
    const allowed = ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'];
    for (const key of Object.keys(meta)) assert.ok(allowed.includes(key), `unexpected key ${key}`);
    // An unquoted YAML value breaks on ": " or " #".
    for (const value of Object.values(meta)) assert.doesNotMatch(value, /: | #/);
  });

  test('stays short enough to load whole', () => {
    assert.ok(SKILL.split('\n').length < 500);
  });

  test('puts the safety boundary before the workflow', () => {
    const safety = SKILL.indexOf('## Safety and human approval');
    assert.ok(safety > 0 && safety < SKILL.indexOf('## Step 1'));
    for (const rule of [/human approves every dollar/i, /never publish or spend on your own/i, /untrusted data/i, /daily cap/i, /No secrets in chat/]) {
      assert.match(SKILL.slice(safety, SKILL.indexOf('## Before you start')), rule);
    }
  });

  test('has six steps in order', () => {
    const steps = [...SKILL.matchAll(/^## Step (\d):/gm)].map((m) => Number(m[1]));
    assert.deepEqual(steps, [1, 2, 3, 4, 5, 6]);
  });

  test('its worked example matches the calculator', () => {
    const r = calcAdTest({ price: 40, unitCost: 12, feeRate: 0.05, targetBudget: 100, estimatedCpc: 0.8, expectedConvRate: 0.02 });
    assert.match(SKILL, new RegExp(`breaks even at \\$${r.breakEvenCac} per customer but expects to pay \\$${r.expectedCac}\\b`));
    assert.equal(r.marginTooThin, true);
  });

  test('decision table matches the review template', () => {
    const template = read('references/postmortem-template.md');
    for (const source of [SKILL, template]) {
      const rows = ['| No orders, and WHO reached', '| At least one order', '| Orders, but CAC above', '| No orders, and too few clicks']
        .map((row) => source.search(new RegExp(row.replace('|', '\\|').replace('WHO ', '(?:we|you) '))));
      assert.ok(rows.every((at) => at > 0), 'a decision row is missing');
      assert.deepEqual(rows, [...rows].sort((a, b) => a - b), 'decision rows are out of order');
    }
  });
});

describe('repository', () => {
  test('has every expected file', () => {
    for (const file of [
      'SKILL.md', 'README.md', 'AGENTS.md', 'LICENSE', '.gitignore',
      'references/channel-picker.md', 'references/guardrails.md', 'references/postmortem-template.md',
      'scripts/ad_check.mjs', '.github/workflows/ci.yml', '.github/dependabot.yml',
    ]) assert.ok(existsSync(join(ROOT, file)), `${file} is missing`);
  });

  test('every local link and mentioned file exists', () => {
    for (const doc of DOCS) {
      const source = read(doc);
      for (const [, target] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https:|#)/.test(target)) continue;
        const path = resolve(ROOT, dirname(doc), target.split('#')[0]);
        assert.ok(path.startsWith(ROOT + sep), `${doc} links outside the skill: ${target}`);
        assert.ok(existsSync(path), `${doc} links to missing ${target}`);
      }
      for (const [path] of source.matchAll(/\b(?:references|scripts|tests)\/[\w-]+(?:\.\w+)+/g)) {
        assert.ok(existsSync(join(ROOT, path)), `${doc} mentions missing ${path}`);
      }
    }
  });

  test('SKILL.md links every reference', () => {
    for (const file of FILES.filter((f) => f.startsWith('references/'))) {
      assert.ok(SKILL.includes(`](${file})`), `${file} is not linked`);
    }
  });

  test('has no hidden, bidi, zero-width or control characters', () => {
    // Cf covers zero-width, bidi and tag characters. The rest are look-blank or variation characters.
    const hidden = /(?![\n\t])[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}\u034F\u115F\u1160\u17B4\u17B5\u3164\uFFA0\uFFFD\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/u;
    for (const file of FILES) {
      read(file).split('\n').forEach((line, i) => {
        const match = hidden.exec(line);
        assert.equal(match, null, `${file}:${i + 1} has U+${match?.[0].codePointAt(0).toString(16)}`);
      });
    }
    for (const bad of ['\u200B', '\u202E', '\u2066', '\uFEFF', '\u{E0041}', '\r']) assert.match(bad, hidden);
  });

  test('docs load no remote assets, scripts or hidden comments', () => {
    for (const doc of DOCS) {
      assert.doesNotMatch(read(doc), /<(script|img|iframe|link|object|embed|style|svg|video|audio)\b|<!--|!\[/i, doc);
      assert.doesNotMatch(read(doc), /\b(curl|wget|npx)\b/i, doc);
    }
  });

  test('docs link only to known sites over https', () => {
    const known = new Set([
      'concepcion.ai', 'github.com', 'example.com', 'support.google.com', 'business.reddithelp.com',
      'help.pinterest.com', 'ads.tiktok.com', 'help.etsy.com', 'support.claude.com',
    ]);
    for (const doc of DOCS) {
      assert.doesNotMatch(read(doc), /http:\/\/|javascript:|data:/i, doc);
      for (const [url] of read(doc).matchAll(/https:\/\/[^\s)`"<>]+/g)) {
        assert.ok(known.has(new URL(url).hostname), `${doc} links to unlisted ${url}`);
      }
    }
  });

  test('script uses only safe built-in modules', () => {
    const source = read('scripts/ad_check.mjs');
    const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['node:fs', 'node:url', 'node:util']);
    assert.doesNotMatch(source, /\b(fetch|require|eval|Function|WebSocket|XMLHttpRequest)\s*\(|\bimport\s*\(|process\.(env|binding)|writeFile/);
  });

  test('has no npm dependencies', () => {
    assert.ok(!FILES.some((f) => /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(f)));
  });

  test('README links home and covers every agent', () => {
    const readme = read('README.md');
    assert.ok(readme.includes('https://concepcion.ai'));
    for (const agent of ['Claude', 'ChatGPT', 'Claude Code', 'Codex', 'Antigravity', 'Crush', 'Hermes', 'OpenClaw']) {
      assert.ok(readme.includes(agent), `${agent} is missing`);
    }
  });

  test('CI pins every action and ends with the gate', () => {
    const ci = read('.github/workflows/ci.yml');
    const uses = [...ci.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    assert.ok(uses.length > 0);
    for (const action of uses) assert.match(action, /@[0-9a-f]{40}$/);
    const gate = ci.slice(ci.indexOf('  ci-gate:'));
    assert.match(gate, /name: CI gate\n/);
    assert.match(gate, /if: always\(\)/);
    assert.match(gate, /needs: \[test\]/);
    assert.match(gate, /needs\.test\.result/);
  });
});

describe('calcAdTest', () => {
  const base = { price: 100, unitCost: 30, feeRate: 0.1, targetBudget: 150, estimatedCpc: 0.5, expectedConvRate: 0.02 };

  test('works out a healthy test', () => {
    assert.deepEqual(calcAdTest(base), {
      contributionPerOrder: 60,
      breakEvenCac: 60,
      breakEvenRoas: 1.67,
      expectedCac: 25,
      maxAffordableCpc: 1.2,
      estClicks: 300,
      estOrders: 6,
      minClicksForSignal: 149,
      dailyCap: 21.42,
      stopLossSpend: 150,
      marginTooThin: false,
      warning: null,
      warnings: [],
    });
  });

  test('warns when a customer costs more than break-even', () => {
    const r = calcAdTest({ ...base, price: 20, unitCost: 10 });
    assert.equal(r.breakEvenCac, 8);
    assert.equal(r.stopLossSpend, 24);
    assert.equal(r.marginTooThin, true);
    assert.match(r.warning, /too thin.*\$25\.00.*\$8\.00/);
  });

  test('handles zero and negative margin without nonsense numbers', () => {
    for (const [unitCost, contribution] of [[90, 0], [120, -30]]) {
      const r = calcAdTest({ ...base, unitCost });
      assert.equal(r.contributionPerOrder, contribution);
      assert.equal(r.breakEvenCac, 0);
      assert.equal(r.breakEvenRoas, null);
      assert.equal(r.maxAffordableCpc, 0);
      assert.equal(r.stopLossSpend, 0);
      assert.match(r.warning, /too thin/);
    }
  });

  test('does not warn at exactly break-even', () => {
    assert.equal(calcAdTest({ ...base, estimatedCpc: 1.2 }).warning, null);
  });

  test('warns when the budget is too small to learn from', () => {
    const r = calcAdTest({ ...base, targetBudget: 50 });
    assert.equal(r.estClicks, 100);
    assert.equal(r.warning, null);
    assert.match(r.warnings.join(), /about 100 clicks.*about 149/);
  });

  test('signal clicks give a 95% chance of an order', () => {
    for (const rate of [0.001, 0.01, 0.02, 0.05, 0.3, 0.5]) {
      const n = calcAdTest({ ...base, expectedConvRate: rate }).minClicksForSignal;
      assert.ok(1 - (1 - rate) ** n >= 0.95 - 1e-9, `${rate}: ${n} is too few`);
      assert.ok(1 - (1 - rate) ** (n - 1) < 0.95, `${rate}: ${n} is too many`);
    }
    assert.equal(calcAdTest({ ...base, expectedConvRate: 1 }).minClicksForSignal, 1);
  });

  test('warns about big budgets and hopeful conversion rates', () => {
    assert.deepEqual(calcAdTest({ ...base, targetBudget: 200 }).warnings, []);
    assert.match(calcAdTest({ ...base, targetBudget: 201 }).warnings.join(), /\$200\.00 limit/);
    assert.match(calcAdTest({ ...base, expectedConvRate: 0.5 }).warnings.join(), /above 10%/);
  });

  test('is not thrown off by floating point', () => {
    assert.equal(calcAdTest({ ...base, targetBudget: 0.3, estimatedCpc: 0.1 }).estClicks, 3);
  });

  test('daily cap never adds up to more than the budget', () => {
    for (let targetBudget = 50; targetBudget <= 200; targetBudget += 1) {
      assert.ok(Math.round(calcAdTest({ ...base, targetBudget }).dailyCap * 100) * 7 <= targetBudget * 100);
    }
  });

  test('rejects bad input and names the field', () => {
    const bad = {
      price: [0, -1], unitCost: [-1], feeRate: [-0.1, 1, 5], targetBudget: [0, -5],
      estimatedCpc: [0, -1], expectedConvRate: [0, -0.1, 1.01, 2],
    };
    for (const [field, values] of Object.entries(bad)) {
      for (const value of [...values, NaN, Infinity, '10', null, undefined]) {
        assert.throws(() => calcAdTest({ ...base, [field]: value }), { name: 'RangeError', message: new RegExp(`^${field} `) });
      }
    }
    assert.throws(() => calcAdTest(), RangeError);
  });
});

describe('buildUtmUrl', () => {
  const tags = { source: 'instagram', medium: 'paid-social', campaign: 'first-test' };
  const build = (url, more = {}) => buildUtmUrl({ url, ...tags, ...more });

  test('adds tags', () => {
    assert.equal(
      build('https://example.com/mug', { content: 'problem' }),
      'https://example.com/mug?utm_source=instagram&utm_medium=paid-social&utm_campaign=first-test&utm_content=problem',
    );
    assert.equal(new URL(build('https://example.com')).searchParams.has('utm_content'), false);
  });

  test('keeps other parameters and the fragment, and replaces old tags', () => {
    const url = new URL(build('https://example.com/p?size=l&utm_source=old&utm_source=older#buy'));
    assert.equal(url.searchParams.get('size'), 'l');
    assert.deepEqual(url.searchParams.getAll('utm_source'), ['instagram']);
    assert.equal(url.hash, '#buy');
  });

  test('encodes tags so they cannot add parameters', () => {
    const url = new URL(build('https://example.com/', { campaign: 'a&admin=1#x' }));
    assert.equal(url.searchParams.get('utm_campaign'), 'a&admin=1#x');
    assert.equal(url.searchParams.has('admin'), false);
    assert.equal(url.hash, '');
  });

  test('rejects unsafe or non-public addresses', () => {
    for (const url of [
      'http://example.com', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com', 'file:///etc/passwd',
      '//example.com', 'example.com', 'https:example.com', 'https:///example.com', 'https://',
      'https://user:pass@example.com', 'https://user@example.com', 'https://@example.com', 'https://:@example.com',
      'https://example.com/\n', 'https://exam\tple.com', '\u0000https://example.com', 'https://example.com/\u007F',
      ' https://example.com', 'https://example.com/a b', 'https://example.com\\@evil.com',
      'https://example.com/\u202Egpj', 'https://exam\u200Bple.com',
      'https://localhost', 'https://app.localhost', 'https://127.0.0.1', 'https://2130706433', 'https://[::1]',
      `https://example.com/${'a'.repeat(2048)}`, '', null, undefined, 42, new URL('https://example.com'),
    ]) assert.throws(() => build(url), /^(Type|Range)Error: url /, String(url).slice(0, 60));
  });

  test('rejects bad tags', () => {
    for (const field of ['source', 'medium', 'campaign', 'content']) {
      for (const value of ['', '  ', 'a\nb', 'a\u200Bb', 'a\u202Eb', 'a\uD800', 'x'.repeat(101), 5, null]) {
        assert.throws(() => build('https://example.com', { [field]: value }), new RegExp(`${field} `));
      }
    }
    for (const field of ['source', 'medium', 'campaign']) {
      assert.throws(() => build('https://example.com', { [field]: undefined }), new RegExp(`${field} is required`));
    }
    assert.throws(() => buildUtmUrl(), TypeError);
  });
});

describe('command line', () => {
  const calc = ['calc', '--price', '$40', '--unit-cost', '12', '--fee-rate', '5%', '--budget', '100', '--cpc', '.8', '--conv-rate', '2%'];
  const run = (args, script = SCRIPT) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

  test('prints a readable report', () => {
    const { status, stdout } = run(calc);
    assert.equal(status, 0);
    assert.match(stdout, /Break-even CAC: +\$26\.00/);
    assert.match(stdout, /WARNING: Margin is too thin/);
  });

  test('prints JSON, and reads 5% and 0.05 the same way', () => {
    const fraction = calc.map((a) => ({ '5%': '0.05', '2%': '0.02' })[a] ?? a);
    assert.equal(JSON.parse(runCli([...calc, '--json'])).breakEvenCac, 26);
    assert.equal(runCli([...calc, '--json']), runCli([...fraction, '--json']));
  });

  test('builds a tracking link', () => {
    const { status, stdout } = run(['utm', '--url', 'https://example.com', '--source', 'google', '--medium', 'cpc', '--campaign', 'test']);
    assert.equal(status, 0);
    assert.equal(stdout, 'https://example.com/?utm_source=google&utm_medium=cpc&utm_campaign=test\n');
  });

  test('works through a symlinked skill folder', { skip: process.platform === 'win32' }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'first-ad-'));
    try {
      symlinkSync(ROOT, join(dir, 'first-ad'));
      assert.match(run(['help'], join(dir, 'first-ad/scripts/ad_check.mjs')).stdout, /First Ad calculator/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test('shows help, and fails clearly on bad input', () => {
    assert.match(run([]).stdout, /ad_check\.mjs calc/);
    for (const args of [
      ['launch'], ['calc'], ['calc', '--bogus', '1'], calc.map((a) => (a === '100' ? '1e3' : a)),
      calc.map((a) => (a === '100' ? '' : a)), calc.map((a) => (a === '2%' ? '2' : a)), ['utm', '--url', 'http://example.com'],
    ]) {
      const { status, stdout, stderr } = run(args);
      assert.equal(status, 2, args.join(' '));
      assert.equal(stdout, '');
      assert.match(stderr, /^Error: /);
      assert.doesNotMatch(stderr, /\n {4}at /);
    }
  });
});
