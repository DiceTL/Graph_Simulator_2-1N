#!/usr/bin/env node
/**
 * T1.3c Refinement Pass — Targeted Chrome Stable Visual Capture Harness
 *
 * STRICT BROWSER POLICY:
 * - Launches ONLY `/usr/bin/google-chrome-stable` via Chrome DevTools Protocol (CDP).
 * - Never falls back to Chromium, Playwright-bundled browsers, or any other browser binary.
 * - Writes strictly to `docs/experiments/octilinear-screenshots-refined/` so the 69 baseline PNGs remain untouched.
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
const OUT_DIR = path.join(REPO_ROOT, 'docs', 'experiments', 'octilinear-screenshots-refined');
const PREVIEW_PORT = 4176;
const CDP_PORT = 9234;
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

const REFINED_SHOTS = [
  { file: 'R01_cross2_W2_B1_L2_ortho_refined.png', fixture: 'cross2', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R02_cross3_W2_B1_L2_ortho_refined.png', fixture: 'cross3', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R03_cross4_W2_B1_L2_ortho_refined.png', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R04_cross4_W2_B1_L2_persp_refined.png', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'R05_cross4_selected_persp_refined.png', fixture: 'cross4', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0, selectEdgeIndex: 0 },
  { file: 'R06_cross5_W2_B1_L2_ortho_refined.png', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R07_cross5_W2_B1_L2_persp_refined.png', fixture: 'cross5', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'R08_congested_fallback_W2_B1_L2_ortho_refined.png', fixture: 'congested_fallback', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R09_congested_fallback_W2_B1_L2_persp_refined.png', fixture: 'congested_fallback', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'R10_k33_W2_B2_L2_ortho_refined.png', fixture: 'k33', w: 'W2', b: 'B2', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R11_k33_W2_B2_L2_persp_refined.png', fixture: 'k33', w: 'W2', b: 'B2', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'R12_k5_W2_B1_L2_ortho_refined.png', fixture: 'k5', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R13_k5_W2_B1_L2_persp_refined.png', fixture: 'k5', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'R14_k6_W2_B1_L2_ortho_refined.png', fixture: 'k6', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R15_star_k1_9_B1_rot45_ortho_refined.png', fixture: 'star_k1_9', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 45 },
  { file: 'R16_star_k1_12_B1_rot0_ortho_refined.png', fixture: 'star_k1_12', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R17_town12_W2_B1_L2_ortho_refined.png', fixture: 'town12', w: 'W2', b: 'B1', l: 'L2', projection: 'orthographic', view: 'topdown', rot: 0 },
  { file: 'R18_town12_W2_B1_L2_persp_refined.png', fixture: 'town12', w: 'W2', b: 'B1', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
  { file: 'R19_town12_W2_B2_L2_persp_refined.png', fixture: 'town12', w: 'W2', b: 'B2', l: 'L2', projection: 'perspective', view: 'angled', rot: 0 },
];

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-octilinear-refined-'));
  let previewProc = null;
  let chromeProc = null;
  let cdp = null;

  try {
    previewProc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort'], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForHttp(`http://127.0.0.1:${PREVIEW_PORT}/prototype-routing.html`, 15000);
    console.log(`Vite preview server listening on http://127.0.0.1:${PREVIEW_PORT}`);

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

    // Main app regression check
    currentErrors = [];
    currentWarnings = [];
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PREVIEW_PORT}/index.html` });
    await sleep(900);
    await waitFrames(6);
    await capturePng('R00_main_topbar_persp_refined.png');
    await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll('header button'));
        const btn = btns.find(b => /Persp|Ortho/i.test(b.textContent || ''));
        if (btn) btn.click();
      })()`,
    });
    await sleep(300);
    await waitFrames(6);
    await capturePng('R00_main_topbar_ortho_refined.png');

    manifest.mainAppVerification = {
      url: `http://127.0.0.1:${PREVIEW_PORT}/index.html`,
      screenshots: ['R00_main_topbar_persp_refined.png', 'R00_main_topbar_ortho_refined.png'],
      consoleErrors: [...currentErrors],
      consoleWarnings: [...currentWarnings],
    };

    for (let i = 0; i < REFINED_SHOTS.length; i++) {
      const shot = REFINED_SHOTS[i];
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
        ui: 'hidden',
      });

      const url = `http://127.0.0.1:${PREVIEW_PORT}/prototype-routing.html?${params.toString()}`;
      await cdp.send('Page.navigate', { url });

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

      await sleep(160);
      await waitFrames(5);
      await capturePng(shot.file);

      manifest.shots.push({
        file: shot.file,
        fixture: shot.fixture,
        envelope: shot.w,
        board: shot.b,
        labels: shot.l,
        projection: shot.projection,
        view: shot.view,
        buildingRotationDeg: shot.rot,
        interactionState: selectedEdgeId ? 'selected_edge' : 'default_unselected',
        selectedEdgeId,
        clearanceReport: protoState.clearanceReport,
        consoleErrors: [...currentErrors],
        consoleWarnings: [...currentWarnings],
      });

      console.log(`Captured ${i + 1}/${REFINED_SHOTS.length}: ${shot.file} (errors: ${currentErrors.length})`);
    }

    const manifestPath = path.join(OUT_DIR, 'manifest-refined.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`Manifest written: ${manifestPath}`);
    const totalProtoErrors = manifest.shots.reduce((sum, s) => sum + s.consoleErrors.length, 0);
    console.log(`Prototype errors: ${totalProtoErrors}; Main-app errors: ${manifest.mainAppVerification.consoleErrors.length}`);
  } finally {
    if (cdp) cdp.close();
    if (chromeProc) chromeProc.kill('SIGTERM');
    if (previewProc) previewProc.kill('SIGTERM');
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
