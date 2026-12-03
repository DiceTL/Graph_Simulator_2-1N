#!/usr/bin/env node
/**
 * T1.3c Experimental Octilinear Routing Prototype — Chrome Stable Visual Capture Harness
 *
 * STRICT BROWSER POLICY:
 * - Launches ONLY `/usr/bin/google-chrome-stable` via Chrome DevTools Protocol (CDP).
 * - Never falls back to Chromium, Playwright-bundled browsers, or any other browser binary.
 * - Fails explicitly if `/usr/bin/google-chrome-stable` is unavailable.
 */

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_BIN = '/usr/bin/google-chrome-stable';
const OUT_DIR = path.join(REPO_ROOT, 'docs', 'experiments', 'octilinear-screenshots');
const PREVIEW_PORT = 4175;
const CDP_PORT = 9233;
const VIEWPORT = { width: 1440, height: 900 };

if (!fs.existsSync(CHROME_BIN)) {
  console.error(`FATAL: Required browser binary not found at ${CHROME_BIN}. Refusing browser substitution.`);
  process.exit(1);
}

const chromeVersion = execFileSync(CHROME_BIN, ['--version'], { encoding: 'utf8' }).trim();
console.log(`Browser verified: ${chromeVersion} (${CHROME_BIN})`);

fs.mkdirSync(OUT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(`CDP error ${msg.error.code}: ${msg.error.message}`));
          else res(msg.result);
        } else if (msg.method) {
          const handlers = this.listeners.get(msg.method);
          if (handlers) {
            for (const fn of handlers) fn(msg.params);
          }
        }
      });
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

/**
 * Targeted comparison matrix covering Groups A-E (plus main-app T1.2 TopBar toggle verification).
 */
const PROTOTYPE_SHOTS = [
  // Group A — Crossing Zone Showcase (all 7 fixtures in both projections + W1/W3 comparisons)
  { file: 'A01_cross2_W2_B1_L2_ortho.png', group: 'A', fixture: 'cross2', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A01_cross2_W2_B1_L2_persp.png', group: 'A', fixture: 'cross2', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A02_cross3_W2_B1_L2_ortho.png', group: 'A', fixture: 'cross3', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A02_cross3_W2_B1_L2_persp.png', group: 'A', fixture: 'cross3', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A03_cross4_W2_B1_L2_ortho.png', group: 'A', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A03_cross4_W2_B1_L2_persp.png', group: 'A', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A04_cross4_W1_B1_L2_ortho.png', group: 'A', fixture: 'cross4', w: 'W1', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A04_cross4_W3_B1_L2_ortho.png', group: 'A', fixture: 'cross4', w: 'W3', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A05_cross5_W2_B1_L2_ortho.png', group: 'A', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A05_cross5_W2_B1_L2_persp.png', group: 'A', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A06_cross5_W1_B1_L2_ortho.png', group: 'A', fixture: 'cross5', w: 'W1', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A06_cross5_W3_B1_L2_ortho.png', group: 'A', fixture: 'cross5', w: 'W3', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A07_near_miss_W2_B1_L2_ortho.png', group: 'A', fixture: 'near_miss', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A07_near_miss_W2_B1_L2_persp.png', group: 'A', fixture: 'near_miss', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A08_nearby_two_W2_B1_L2_ortho.png', group: 'A', fixture: 'nearby_two', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A08_nearby_two_W2_B1_L2_persp.png', group: 'A', fixture: 'nearby_two', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A09_congested_fallback_W2_B1_L2_ortho.png', group: 'A', fixture: 'congested_fallback', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'A09_congested_fallback_W2_B1_L2_persp.png', group: 'A', fixture: 'congested_fallback', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'A10_congested_fallback_W2_B3_L2_persp.png', group: 'A', fixture: 'congested_fallback', w: 'W2', b: 'B3', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },

  // Group B — Label Strategy Comparison (L1, L2, L3, unselected default)
  { file: 'B01_cross3_L1_ortho.png', group: 'B', fixture: 'cross3', w: 'W2', b: 'B1', l: 'L1', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B01_cross3_L2_ortho.png', group: 'B', fixture: 'cross3', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B01_cross3_L3_ortho.png', group: 'B', fixture: 'cross3', w: 'W2', b: 'B1', l: 'L3', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B02_cross4_L1_persp.png', group: 'B', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L1', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'B02_cross4_L2_persp.png', group: 'B', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'B02_cross4_L3_persp.png', group: 'B', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L3', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'B03_cross5_L1_persp.png', group: 'B', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L1', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'B03_cross5_L3_persp.png', group: 'B', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L3', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'B04_k5_L1_ortho.png', group: 'B', fixture: 'k5', w: 'W2', b: 'B1', l: 'L1', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B04_k5_L2_ortho.png', group: 'B', fixture: 'k5', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B04_k5_L3_ortho.png', group: 'B', fixture: 'k5', w: 'W2', b: 'B1', l: 'L3', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B05_k6_L1_ortho.png', group: 'B', fixture: 'k6', w: 'W2', b: 'B1', l: 'L1', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B05_k6_L2_ortho.png', group: 'B', fixture: 'k6', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'B05_k6_L3_ortho.png', group: 'B', fixture: 'k6', w: 'W2', b: 'B1', l: 'L3', projection: 'orthographic', view: 'topdown', rot: 0 },

  // Group C — Representative Graph Topologies (both projections)
  { file: 'C01_planar_k4_ortho.png', group: 'C', fixture: 'planar_k4', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'C01_planar_k4_persp.png', group: 'C', fixture: 'planar_k4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'C02_k4_square_ortho.png', group: 'C', fixture: 'k4_square', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'C02_k4_square_persp.png', group: 'C', fixture: 'k4_square', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'C03_k33_ortho.png', group: 'C', fixture: 'k33', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'C03_k33_persp.png', group: 'C', fixture: 'k33', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'C04_k5_persp.png', group: 'C', fixture: 'k5', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'C05_k6_persp.png', group: 'C', fixture: 'k6', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'C06_directed_reciprocal_ortho.png', group: 'C', fixture: 'directed_reciprocal_crossing', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'C06_directed_reciprocal_persp.png', group: 'C', fixture: 'directed_reciprocal_crossing', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },

  // Group D — Building Access, Capacity & Packing (B1/B2/B3, W1/W2/W3, 0° vs 45°)
  { file: 'D01_star_k1_9_B1_rot0_ortho.png', group: 'D', fixture: 'star_k1_9', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D01_star_k1_9_B1_rot45_ortho.png', group: 'D', fixture: 'star_k1_9', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 45 },
  { file: 'D01_star_k1_9_B1_rot45_persp.png', group: 'D', fixture: 'star_k1_9', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 45 },
  { file: 'D02_star_k1_12_B1_rot0_ortho.png', group: 'D', fixture: 'star_k1_12', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D02_star_k1_12_B2_rot0_ortho.png', group: 'D', fixture: 'star_k1_12', w: 'W2', b: 'B2', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D02_star_k1_12_B3_rot0_ortho.png', group: 'D', fixture: 'star_k1_12', w: 'W2', b: 'B3', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D02_star_k1_12_B1_rot45_persp.png', group: 'D', fixture: 'star_k1_12', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 45 },
  { file: 'D03_narrow_corridor_W1_B1_ortho.png', group: 'D', fixture: 'narrow_corridor_stress', w: 'W1', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D03_narrow_corridor_W2_B1_ortho.png', group: 'D', fixture: 'narrow_corridor_stress', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D03_narrow_corridor_W3_B1_ortho.png', group: 'D', fixture: 'narrow_corridor_stress', w: 'W3', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D03_narrow_corridor_W3_B2_ortho.png', group: 'D', fixture: 'narrow_corridor_stress', w: 'W3', b: 'B2', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D03_narrow_corridor_W3_B3_ortho.png', group: 'D', fixture: 'narrow_corridor_stress', w: 'W3', b: 'B3', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D04_town12_W2_B1_ortho.png', group: 'D', fixture: 'town12', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'D04_town12_W2_B1_persp.png', group: 'D', fixture: 'town12', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'D04_town12_W2_B2_persp.png', group: 'D', fixture: 'town12', w: 'W2', b: 'B2', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'D04_town12_W2_B3_persp.png', group: 'D', fixture: 'town12', w: 'W2', b: 'B3', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },

  // Group E — Selected-Edge Interaction & Controls HUD Verification
  { file: 'E01_cross4_selected_persp.png', group: 'E', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0, selectEdgeIndex: 0 },
  { file: 'E02_cross5_selected_overpass_persp.png', group: 'E', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0, selectEdgeIndex: 4 },
  { file: 'E03_congested_fallback_selected_persp.png', group: 'E', fixture: 'congested_fallback', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0, selectEdgeIndex: 5 },
  { file: 'E04_k5_selected_ortho.png', group: 'E', fixture: 'k5', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0, selectEdgeIndex: 2 },
  { file: 'E05_k6_selected_ortho.png', group: 'E', fixture: 'k6', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0, selectEdgeIndex: 3 },
  { file: 'E06_directed_reciprocal_selected_persp.png', group: 'E', fixture: 'directed_reciprocal_crossing', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0, selectEdgeIndex: 1 },
  { file: 'E07_star_k1_12_selected_ortho.png', group: 'E', fixture: 'star_k1_12', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0, selectEdgeIndex: 0 },
  { file: 'E08_ui_controls_cross4_persp.png', group: 'E', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0, showUi: true },
];

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-octilinear-proto-'));
  let previewProc = null;
  let chromeProc = null;
  let cdp = null;

  try {
    // 1. Start Vite preview server for built dist/
    previewProc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort'], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForHttp(`http://127.0.0.1:${PREVIEW_PORT}/prototype-routing.html`, 15000);
    console.log(`Vite preview server listening on http://127.0.0.1:${PREVIEW_PORT}`);

    // 2. Launch /usr/bin/google-chrome-stable ONLY
    const chromeArgs = [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      '--force-device-scale-factor=1',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      'about:blank',
    ];
    chromeProc = spawn(CHROME_BIN, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 15000);

    const targets = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then((r) => r.json());
    const pageTarget = targets.find((t) => t.type === 'page') ?? targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Could not find Chrome Stable CDP page target');
    }

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    let currentErrors = [];
    let currentWarnings = [];

    cdp.on('Runtime.exceptionThrown', (params) => {
      const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'Uncaught exception';
      currentErrors.push(desc);
    });
    cdp.on('Runtime.consoleAPICalled', (params) => {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (params.type === 'error') currentErrors.push(text);
      else if (params.type === 'warning') currentWarnings.push(text);
    });
    cdp.on('Log.entryAdded', (params) => {
      const entry = params.entry;
      if (entry.level === 'error') currentErrors.push(entry.text);
      else if (entry.level === 'warning') currentWarnings.push(entry.text);
    });

    const waitFrames = async (count = 4) => {
      await cdp.send('Runtime.evaluate', {
        awaitPromise: true,
        expression: `new Promise(r => {
          let n = ${count};
          const step = () => (--n <= 0 ? r(true) : requestAnimationFrame(step));
          requestAnimationFrame(step);
        })`,
      });
    };

    const capturePng = async (filename) => {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const outPath = path.join(OUT_DIR, filename);
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
      return outPath;
    };

    const manifest = {
      generatedAt: new Date().toISOString(),
      browser: chromeVersion,
      browserPath: CHROME_BIN,
      viewport: VIEWPORT,
      mainAppVerification: {},
      shots: [],
    };

    // 3. Verify T1.2 TopBar Persp/Ortho toggle on main app (index.html)
    currentErrors = [];
    currentWarnings = [];
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PREVIEW_PORT}/index.html` });
    await sleep(900);
    await waitFrames(6);

    const beforeToggleText = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll('header button'));
        const btn = btns.find(b => /Persp|Ortho/i.test(b.textContent || ''));
        return btn ? btn.textContent.trim() : null;
      })()`,
    });
    await capturePng('00_main_topbar_persp.png');

    const afterToggleText = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll('header button'));
        const btn = btns.find(b => /Persp|Ortho/i.test(b.textContent || ''));
        if (!btn) return null;
        btn.click();
        return btn.textContent.trim();
      })()`,
    });
    await sleep(300);
    await waitFrames(6);
    const confirmedToggleText = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll('header button'));
        const btn = btns.find(b => /Persp|Ortho/i.test(b.textContent || ''));
        return btn ? btn.textContent.trim() : null;
      })()`,
    });
    await capturePng('00_main_topbar_ortho.png');

    manifest.mainAppVerification = {
      url: `http://127.0.0.1:${PREVIEW_PORT}/index.html`,
      beforeToggleButtonText: beforeToggleText.result?.value ?? null,
      afterClickImmediateText: afterToggleText.result?.value ?? null,
      afterToggleButtonText: confirmedToggleText.result?.value ?? null,
      screenshots: ['00_main_topbar_persp.png', '00_main_topbar_ortho.png'],
      consoleErrors: [...currentErrors],
      consoleWarnings: [...currentWarnings],
    };
    console.log(
      `Main app TopBar toggle verified: "${manifest.mainAppVerification.beforeToggleButtonText}" -> "${manifest.mainAppVerification.afterToggleButtonText}" (errors: ${currentErrors.length})`,
    );

    // 4. Capture all targeted prototype comparison matrix shots
    for (let i = 0; i < PROTOTYPE_SHOTS.length; i++) {
      const shot = PROTOTYPE_SHOTS[i];
      currentErrors = [];
      currentWarnings = [];

      const params = new URLSearchParams({
        fixture: shot.fixture,
        w: shot.w,
        b: shot.b,
        l: shot.l,
        projection: shot.projection,
        view: shot.view,
        rot: String(shot.rot),
        grid: 'on',
      });
      if (!shot.showUi) {
        params.set('ui', 'hidden');
      }

      const url = `http://127.0.0.1:${PREVIEW_PORT}/prototype-routing.html?${params.toString()}`;
      await cdp.send('Page.navigate', { url });

      // Wait for window.__OCTILINEAR_PROTOTYPE__.ready
      const deadline = Date.now() + 15000;
      let protoState = null;
      while (Date.now() < deadline) {
        const evalRes = await cdp.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `window.__OCTILINEAR_PROTOTYPE__ ?? null`,
        });
        const val = evalRes.result?.value;
        if (val && val.ready && val.fixture === shot.fixture) {
          protoState = val;
          break;
        }
        await sleep(80);
      }
      if (!protoState) {
        throw new Error(`Timed out waiting for prototype ready on ${shot.file}`);
      }

      // If this is a selected-edge shot, resolve exact edgeId by index and reload with selectEdge
      let selectedEdgeId = null;
      if (typeof shot.selectEdgeIndex === 'number' && protoState.edgeIds?.length > 0) {
        selectedEdgeId = protoState.edgeIds[Math.min(shot.selectEdgeIndex, protoState.edgeIds.length - 1)];
        params.set('selectEdge', selectedEdgeId);
        await cdp.send('Page.navigate', {
          url: `http://127.0.0.1:${PREVIEW_PORT}/prototype-routing.html?${params.toString()}`,
        });
        const selDeadline = Date.now() + 10000;
        while (Date.now() < selDeadline) {
          const evalRes = await cdp.send('Runtime.evaluate', {
            returnByValue: true,
            expression: `window.__OCTILINEAR_PROTOTYPE__ ?? null`,
          });
          const val = evalRes.result?.value;
          if (val && val.ready && val.selectedEdgeId === selectedEdgeId) {
            protoState = val;
            break;
          }
          await sleep(80);
        }
      }

      // Let Three.js render multiple frames cleanly
      await sleep(160);
      await waitFrames(5);

      await capturePng(shot.file);

      manifest.shots.push({
        file: shot.file,
        group: shot.group,
        fixture: shot.fixture,
        envelope: shot.w,
        board: shot.b,
        labels: shot.l,
        projection: shot.projection,
        view: shot.view,
        buildingRotationDeg: shot.rot,
        uiVisible: Boolean(shot.showUi),
        interactionState: selectedEdgeId ? 'selected_edge' : 'default_unselected',
        selectedEdgeId,
        clearanceReport: protoState.clearanceReport,
        consoleErrors: [...currentErrors],
        consoleWarnings: [...currentWarnings],
      });

      if ((i + 1) % 10 === 0 || i === PROTOTYPE_SHOTS.length - 1) {
        console.log(`Captured ${i + 1}/${PROTOTYPE_SHOTS.length}: ${shot.file} (errors: ${currentErrors.length})`);
      }
    }

    const manifestPath = path.join(OUT_DIR, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`Manifest written: ${manifestPath} (${manifest.shots.length} prototype shots + 2 main-app shots)`);

    const totalErrors =
      manifest.mainAppVerification.consoleErrors.length +
      manifest.shots.reduce((sum, s) => sum + s.consoleErrors.length, 0);
    console.log(`Total console/runtime errors across all captures: ${totalErrors}`);
  } finally {
    if (cdp) cdp.close();
    if (chromeProc) chromeProc.kill('SIGTERM');
    if (previewProc) previewProc.kill('SIGTERM');
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // best effort cleanup
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
