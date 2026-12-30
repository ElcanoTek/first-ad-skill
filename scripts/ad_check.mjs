#!/usr/bin/env node
// First Ad calculator. No dependencies, no network, no file writes.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const TEST_DAYS = 7;
const STOP_LOSS_MULTIPLE = 3;
const MAX_TEST_BUDGET = 200;
const EPSILON = 1e-9;
const MAX_URL_LENGTH = 2048;
const MAX_UTM_LENGTH = 100;

const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const dollars = (n) => `$${n.toFixed(2)}`;

function checkNumber(name, value, isValid, rule) {
  if (typeof value !== 'number' || !Number.isFinite(value) || !isValid(value)) {
    throw new RangeError(`${name} must be ${rule}`);
  }
}

/**
 * Work out whether a small ad test can pay for itself.
 * Rates are fractions: 0.02 means 2%. Money results are rounded to cents.
 */
export function calcAdTest({
  price, unitCost, feeRate, targetBudget, estimatedCpc, expectedConvRate,
} = {}) {
  checkNumber('price', price, (n) => n > 0, 'a number above 0');
  checkNumber('unitCost', unitCost, (n) => n >= 0, 'a number of 0 or more');
  checkNumber('feeRate', feeRate, (n) => n >= 0 && n < 1, 'a fraction from 0 up to 1 (0.05 means 5%)');
  checkNumber('targetBudget', targetBudget, (n) => n > 0, 'a number above 0');
  checkNumber('estimatedCpc', estimatedCpc, (n) => n > 0, 'a number above 0');
  checkNumber('expectedConvRate', expectedConvRate, (n) => n > 0 && n <= 1, 'a fraction above 0, up to 1 (0.02 means 2%)');

  const contribution = price - unitCost - price * feeRate;
  const profitable = contribution > EPSILON;
  const cac = profitable ? contribution : 0;
  const expectedCac = estimatedCpc / expectedConvRate;
  const estClicks = Math.floor(targetBudget / estimatedCpc + EPSILON);

  // Clicks for a 95% chance of at least one order if the expected rate is right.
  const minClicksForSignal = expectedConvRate === 1
    ? 1
    : Math.ceil(Math.log(0.05) / Math.log1p(-expectedConvRate) - EPSILON);

  let marginWarning = null;
  if (!profitable) {
    marginWarning = 'Margin is too thin for paid ads: you make nothing on an order even before paying for the ad.';
  } else if (expectedCac > cac + EPSILON) {
    marginWarning = `Margin is too thin for paid ads at these numbers: a customer should cost about ${dollars(expectedCac)}, but you break even at ${dollars(cac)}.`;
  }

  const warnings = marginWarning ? [marginWarning] : [];
  if (estClicks < minClicksForSignal) {
    warnings.push(`This budget buys about ${estClicks} clicks, but you need about ${minClicksForSignal} for a useful signal. No orders would not prove much.`);
  }
  if (targetBudget > MAX_TEST_BUDGET) {
    warnings.push(`This is more than the ${dollars(MAX_TEST_BUDGET)} limit for a first test.`);
  }
  if (expectedConvRate > 0.1) {
    warnings.push('A conversion rate above 10% is rare for people who do not know you. Check that it is not a typo.');
  }

  return {
    contributionPerOrder: cents(contribution),
    breakEvenCac: cents(cac),
    breakEvenRoas: profitable ? cents(price / contribution) : null,
    expectedCac: cents(expectedCac),
    maxAffordableCpc: cents(cac * expectedConvRate),
    estClicks,
    estOrders: cents(estClicks * expectedConvRate),
    minClicksForSignal,
    dailyCap: Math.floor((targetBudget / TEST_DAYS) * 100 + EPSILON) / 100,
    stopLossSpend: cents(Math.min(targetBudget, cac * STOP_LOSS_MULTIPLE)),
    marginTooThin: marginWarning !== null,
    warning: marginWarning,
    warnings,
  };
}

// Control, invisible formatting (including bidi), surrogate and line separator characters.
const UNSAFE_CHARS = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

function cleanTag(name, value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${name} is required and must be text`);
  }
  if (UNSAFE_CHARS.test(value)) {
    throw new TypeError(`${name} contains control or invisible characters`);
  }
  const tag = value.trim();
  if (tag.length > MAX_UTM_LENGTH) {
    throw new RangeError(`${name} must be ${MAX_UTM_LENGTH} characters or fewer`);
  }
  return tag;
}

/** Add tracking tags to a public https:// address. Existing UTM tags of the same name are replaced. */
export function buildUtmUrl({ url, source, medium, campaign, content } = {}) {
  if (typeof url !== 'string' || url === '') throw new TypeError('url is required and must be text');
  if (url.length > MAX_URL_LENGTH) throw new RangeError(`url must be ${MAX_URL_LENGTH} characters or fewer`);
  // Check the raw text: the URL parser silently strips tabs and newlines and fixes backslashes.
  if (UNSAFE_CHARS.test(url) || /[\s\\]/u.test(url)) {
    throw new TypeError('url contains spaces, backslashes, control or invisible characters');
  }
  if (!/^https:\/\/[^/]/i.test(url)) throw new TypeError('url must start with https://');

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError('url is not a valid web address');
  }
  const authority = url.slice('https://'.length).split(/[/?#]/, 1)[0];
  if (parsed.username || parsed.password || authority.includes('@')) {
    throw new TypeError('url must not contain a username or password');
  }
  const host = parsed.hostname.replace(/\.$/, '');
  if (!host.includes('.') || host.startsWith('[') || /\.\d+$/.test(host) || host.endsWith('.localhost')) {
    throw new TypeError('url must use a public domain name, such as example.com');
  }

  parsed.searchParams.set('utm_source', cleanTag('source', source));
  parsed.searchParams.set('utm_medium', cleanTag('medium', medium));
  parsed.searchParams.set('utm_campaign', cleanTag('campaign', campaign));
  if (content !== undefined) parsed.searchParams.set('utm_content', cleanTag('content', content));
  return parsed.href;
}

const HELP = `First Ad calculator

  node scripts/ad_check.mjs calc --price 40 --unit-cost 12 --fee-rate 5% \\
       --budget 100 --cpc 0.80 --conv-rate 2% [--json]

  node scripts/ad_check.mjs utm --url https://example.com/mug --source instagram \\
       --medium paid-social --campaign first-test [--content problem]

Rates can be written as 2% or 0.02. Nothing is sent anywhere.`;

function readNumber(flag, raw, { rate = false } = {}) {
  if (raw === undefined) throw new TypeError(`--${flag} is required`);
  const match = (rate ? /^(\d+(?:\.\d+)?|\.\d+)(%?)$/ : /^\$?(\d+(?:\.\d+)?|\.\d+)()$/).exec(raw.trim());
  if (!match) throw new TypeError(`--${flag} must be a plain number${rate ? ', such as 2% or 0.02' : ', such as 40'}`);
  return match[2] ? Number(match[1]) / 100 : Number(match[1]);
}

function formatReport(r) {
  const lines = [
    `Break-even CAC:         ${dollars(r.breakEvenCac)} (the most you can pay for one order)`,
    `Expected CAC:           ${dollars(r.expectedCac)}`,
    `Break-even ROAS:        ${r.breakEvenRoas === null ? 'none (no margin)' : `${r.breakEvenRoas.toFixed(2)}x`}`,
    `Most to pay per click:  ${dollars(r.maxAffordableCpc)}`,
    `Clicks you can buy:     about ${r.estClicks}`,
    `Orders to expect:       about ${r.estOrders}`,
    `Clicks for a signal:    about ${r.minClicksForSignal}`,
    `Daily cap (${TEST_DAYS} days):     ${dollars(r.dailyCap)}`,
    `Stop if no orders by:   ${dollars(r.stopLossSpend)}`,
    '',
    ...r.warnings.map((w) => `WARNING: ${w}`),
  ];
  if (r.warnings.length === 0) lines.push('The arithmetic works on paper. These are estimates, not a promise.');
  return lines.join('\n');
}

const text = { type: 'string' };

/** Run the command line and return the text to print. Throws on bad input. */
export function runCli(argv) {
  const [command, ...args] = argv;
  if (command === undefined || command === 'help' || argv.includes('--help') || argv.includes('-h')) return HELP;

  if (command === 'calc') {
    const { values } = parseArgs({
      args,
      options: {
        price: text, 'unit-cost': text, 'fee-rate': text, budget: text, cpc: text, 'conv-rate': text,
        json: { type: 'boolean' },
      },
    });
    const result = calcAdTest({
      price: readNumber('price', values.price),
      unitCost: readNumber('unit-cost', values['unit-cost']),
      feeRate: readNumber('fee-rate', values['fee-rate'], { rate: true }),
      targetBudget: readNumber('budget', values.budget),
      estimatedCpc: readNumber('cpc', values.cpc),
      expectedConvRate: readNumber('conv-rate', values['conv-rate'], { rate: true }),
    });
    return values.json ? JSON.stringify(result, null, 2) : formatReport(result);
  }

  if (command === 'utm') {
    const { values } = parseArgs({
      args,
      options: { url: text, source: text, medium: text, campaign: text, content: text },
    });
    return buildUtmUrl(values);
  }

  throw new TypeError('Unknown command. Use calc, utm or help.');
}

// Resolve symlinks, because skills are often linked into an agent's folder.
function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    console.log(runCli(process.argv.slice(2)));
  } catch (error) {
    console.error(`Error: ${error.message}\nRun with --help for examples.`);
    process.exitCode = 2;
  }
}
