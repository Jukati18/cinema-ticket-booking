#!/usr/bin/env node
/* global process, console, Buffer, fetch, AbortSignal, setTimeout, performance, PerformanceObserver */
/**
 * Measure CSR vs SSR page performance and verify raw HTML.
 *
 * Usage (run from apps/web):
 *   node scripts/measure-ssr-csr.mjs
 *   node scripts/measure-ssr-csr.mjs --csr=<url> --ssr=<url> --runs=5 --title="Movie title"
 *
 * Environment variables (CLI args take priority):
 *   CSR_URL, SSR_URL, RUNS, MOVIE_TITLE
 */
import { chromium } from '@playwright/test';

const DEFAULT_CSR_URL =
  'https://cinema-ticket-booking-phi.vercel.app/movies/11111111-1111-4111-8111-111111111101';
const DEFAULT_SSR_URL =
  'https://cinema-ticket-booking-phi.vercel.app/share/movies/11111111-1111-4111-8111-111111111101';
const DEFAULT_TITLE = 'Hành trình giữa các vì sao';

const NAV_TIMEOUT_MS = 90_000; // Render free tier cold start can be slow
const IDLE_TIMEOUT_MS = 30_000;
const FCP_TIMEOUT_MS = 10_000;
const SETTLE_MS = 500; // let late CDP events arrive after network idle

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(arg);
    if (match) out[match[1]] = match[2] ?? 'true';
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(
    'Usage: node scripts/measure-ssr-csr.mjs [--csr=URL] [--ssr=URL] [--runs=5] [--title="Movie title"]',
  );
  process.exit(0);
}

const CSR_URL = args.csr ?? process.env.CSR_URL ?? DEFAULT_CSR_URL;
const SSR_URL = args.ssr ?? process.env.SSR_URL ?? DEFAULT_SSR_URL;
const MOVIE_TITLE = args.title ?? process.env.MOVIE_TITLE ?? DEFAULT_TITLE;
const RUNS = Number(args.runs ?? process.env.RUNS ?? 5);

if (!Number.isInteger(RUNS) || RUNS < 1) {
  console.error('--runs must be a positive integer');
  process.exit(1);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Load the page once in a fresh context so Render/Vercel caches are warm. */
async function warmUp(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {});
    return response?.status() ?? 0;
  } finally {
    await context.close();
  }
}

/** One measurement in a brand-new browser context with the HTTP cache disabled. */
async function measureOnce(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    let requests = 0;
    let encodedBytes = 0;
    const tracked = new Set();

    cdp.on('Network.requestWillBeSent', (event) => {
      if (event.request.url.startsWith('data:')) return;
      requests += 1;
      tracked.add(event.requestId);
    });
    cdp.on('Network.loadingFinished', (event) => {
      if (tracked.has(event.requestId)) encodedBytes += event.encodedDataLength;
    });

    const response = await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
    if (!response || !response.ok()) {
      throw new Error(`Unexpected status ${response?.status()} for ${url}`);
    }
    // Include API calls the CSR page makes after the load event.
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS }).catch(() => {});
    await page.waitForTimeout(SETTLE_MS);

    const timing = await page.evaluate(
      (fcpTimeout) =>
        new Promise((resolve) => {
          const nav = performance.getEntriesByType('navigation')[0];
          const finish = (fcp) =>
            resolve({ ttfb: nav.responseStart, load: nav.loadEventEnd, fcp });

          const existing = performance.getEntriesByName('first-contentful-paint')[0];
          if (existing) {
            finish(existing.startTime);
            return;
          }
          const observer = new PerformanceObserver((list) => {
            const entry = list.getEntriesByName('first-contentful-paint')[0];
            if (entry) {
              observer.disconnect();
              finish(entry.startTime);
            }
          });
          observer.observe({ type: 'paint', buffered: true });
          setTimeout(() => {
            observer.disconnect();
            finish(null);
          }, fcpTimeout);
        }),
      FCP_TIMEOUT_MS,
    );

    if (timing.fcp === null || !timing.load) {
      throw new Error(`Incomplete timing for ${url}: ${JSON.stringify(timing)}`);
    }

    return {
      ttfb: timing.ttfb,
      fcp: timing.fcp,
      load: timing.load,
      transferKB: encodedBytes / 1024,
      requests,
    };
  } finally {
    await context.close();
  }
}

async function measureUrl(browser, label, url) {
  const runs = [];
  for (let i = 1; i <= RUNS; i += 1) {
    const result = await measureOnce(browser, url);
    runs.push(result);
    console.error(
      `  [${label}] run ${i}/${RUNS}: TTFB ${result.ttfb.toFixed(0)} ms, FCP ${result.fcp.toFixed(0)} ms, ` +
        `load ${result.load.toFixed(0)} ms, ${result.transferKB.toFixed(1)} KB, ${result.requests} req`,
    );
  }
  return runs;
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: { Accept: 'text/html', 'Accept-Encoding': 'gzip, br' },
    signal: AbortSignal.timeout(NAV_TIMEOUT_MS),
  });
  const html = await response.text();
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    contentEncoding: response.headers.get('content-encoding') ?? '(none)',
    html,
  };
}

function hasMeta(html, property) {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=["']${property}["'][^>]*content=["'][^"']+["']`,
    'i',
  );
  const reversed = new RegExp(
    `<meta[^>]+content=["'][^"']+["'][^>]*(?:property|name)=["']${property}["']`,
    'i',
  );
  return pattern.test(html) || reversed.test(html);
}

async function verifyRawHtml() {
  const [csr, ssr] = await Promise.all([fetchHtml(CSR_URL), fetchHtml(SSR_URL)]);

  const checks = [
    ['SSR returns 200 text/html', ssr.status === 200 && ssr.contentType.includes('text/html')],
    [`SSR HTML contains movie title "${MOVIE_TITLE}"`, ssr.html.includes(MOVIE_TITLE)],
    ['SSR HTML has og:title', hasMeta(ssr.html, 'og:title')],
    ['SSR HTML has og:description', hasMeta(ssr.html, 'og:description')],
    ['SSR HTML has og:image', hasMeta(ssr.html, 'og:image')],
    ['CSR returns 200 text/html', csr.status === 200 && csr.contentType.includes('text/html')],
    ['CSR HTML contains <div id="root"></div>', /<div id=["']root["']>\s*<\/div>/i.test(csr.html)],
    [`CSR HTML does NOT contain movie title`, !csr.html.includes(MOVIE_TITLE)],
    ['CSR HTML has no og:title', !hasMeta(csr.html, 'og:title')],
  ];

  console.log('\n### Raw HTML verification\n');
  console.log('| Check | Result |');
  console.log('|---|:---:|');
  for (const [name, ok] of checks) {
    console.log(`| ${name} | ${ok ? 'PASS' : 'FAIL'} |`);
  }
  console.log(
    `\nRaw HTML size (decoded): CSR ${(Buffer.byteLength(csr.html) / 1024).toFixed(1)} KB, ` +
      `SSR ${(Buffer.byteLength(ssr.html) / 1024).toFixed(1)} KB. ` +
      `Content-Encoding: CSR ${csr.contentEncoding}, SSR ${ssr.contentEncoding}.`,
  );

  return checks.every(([, ok]) => ok);
}

function diffPercent(csrValue, ssrValue) {
  if (!csrValue) return 'n/a';
  const diff = ((ssrValue - csrValue) / csrValue) * 100;
  return `${diff > 0 ? '+' : ''}${diff.toFixed(0)}%`;
}

function printComparison(csrRuns, ssrRuns) {
  const metrics = [
    ['TTFB (ms)', 'ttfb', 0],
    ['FCP (ms)', 'fcp', 0],
    ['Load time (ms)', 'load', 0],
    ['Transfer size (KB)', 'transferKB', 1],
    ['HTTP requests', 'requests', 0],
  ];

  console.log(`\n### CSR vs SSR - median of ${RUNS} runs (no cache, fresh context)\n`);
  console.log('| Metric | CSR | SSR | SSR vs CSR |');
  console.log('|---|---:|---:|---:|');
  for (const [label, key, digits] of metrics) {
    const csrMedian = median(csrRuns.map((run) => run[key]));
    const ssrMedian = median(ssrRuns.map((run) => run[key]));
    console.log(
      `| ${label} | ${csrMedian.toFixed(digits)} | ${ssrMedian.toFixed(digits)} | ${diffPercent(csrMedian, ssrMedian)} |`,
    );
  }

  console.log('\n<details><summary>Raw runs</summary>\n');
  console.log('| Page | Run | TTFB (ms) | FCP (ms) | Load (ms) | KB | Requests |');
  console.log('|---|---:|---:|---:|---:|---:|---:|');
  for (const [label, runs] of [
    ['CSR', csrRuns],
    ['SSR', ssrRuns],
  ]) {
    runs.forEach((run, index) => {
      console.log(
        `| ${label} | ${index + 1} | ${run.ttfb.toFixed(0)} | ${run.fcp.toFixed(0)} | ${run.load.toFixed(0)} | ${run.transferKB.toFixed(1)} | ${run.requests} |`,
      );
    });
  }
  console.log('\n</details>');
}

async function main() {
  console.error(`CSR URL: ${CSR_URL}`);
  console.error(`SSR URL: ${SSR_URL}`);
  console.error(`Runs per URL: ${RUNS}\n`);

  const browser = await chromium.launch({ headless: true });
  try {
    console.error('Warm-up (1 load per URL)...');
    for (const [label, url] of [
      ['CSR', CSR_URL],
      ['SSR', SSR_URL],
    ]) {
      const status = await warmUp(browser, url);
      console.error(`  [${label}] warm-up status ${status}`);
    }

    console.error('\nMeasuring...');
    const csrRuns = await measureUrl(browser, 'CSR', CSR_URL);
    const ssrRuns = await measureUrl(browser, 'SSR', SSR_URL);

    printComparison(csrRuns, ssrRuns);
  } finally {
    await browser.close();
  }

  const htmlOk = await verifyRawHtml();
  if (!htmlOk) process.exitCode = 1;
}

main().catch((error) => {
  console.error('\nMeasurement failed:', error);
  process.exit(1);
});
