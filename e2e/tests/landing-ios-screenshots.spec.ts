import { test } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { seedLandingServer, iosServerUrl } from '../helpers/landingSeed';

const OUT_DIR = process.env.LANDING_SCREENSHOT_OUT_DIR
  ?? path.resolve(__dirname, '../../../blab-hosting/web/public/screenshots');
const ROOT_DIR = path.resolve(__dirname, '../..');
const DERIVED_DATA = path.resolve(__dirname, '../.tmp/landing-ios-derived-data');
const BUNDLE_ID = 'gg.blab.app';
const SCREENSHOTS = [
  'login',
  'messaging',
  'mobile-chat',
  'server-branding',
  'roles',
  'voice-channel',
] as const;
const THEMES = ['light', 'dark'] as const;

type Device = {
  name: string;
  udid: string;
  isAvailable: boolean;
  state: string;
};

type ScreenshotName = typeof SCREENSHOTS[number];
type ThemeName = typeof THEMES[number];

function run(command: string, args: string[], options: { env?: NodeJS.ProcessEnv; stdio?: 'inherit' | 'pipe' } = {}) {
  return execFileSync(command, args, {
    cwd: ROOT_DIR,
    stdio: options.stdio ?? 'inherit',
    env: { ...process.env, ...options.env },
  });
}

function tryRun(command: string, args: string[], options: { env?: NodeJS.ProcessEnv; stdio?: 'inherit' | 'pipe' } = {}) {
  try {
    return run(command, args, options);
  } catch {
    return null;
  }
}

function resolveSimulatorUDID() {
  const requestedName = process.env.IOS_SCREENSHOT_DEVICE ?? 'iPhone 17';
  const output = run('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { stdio: 'pipe' });
  const parsed = JSON.parse(output.toString()) as { devices: Record<string, Device[]> };
  const runtimes = Object.keys(parsed.devices).sort().reverse();
  for (const runtime of runtimes) {
    const device = parsed.devices[runtime].find(candidate => (
      candidate.name === requestedName && candidate.isAvailable
    ));
    if (device) return device.udid;
  }
  throw new Error(`Could not find available iOS simulator named ${requestedName}`);
}

function selectedValues<T extends readonly string[]>(
  envName: string,
  allowed: T,
  fallback: readonly T[number][]
): T[number][] {
  const raw = process.env[envName];
  if (!raw) return [...fallback];
  const requested = raw.split(',').map(value => value.trim()).filter(Boolean);
  for (const value of requested) {
    if (!(allowed as readonly string[]).includes(value)) {
      throw new Error(`${envName} contains unknown value "${value}". Allowed: ${allowed.join(', ')}`);
    }
  }
  return requested as T[number][];
}

function simulatorState(udid: string) {
  const output = run('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { stdio: 'pipe' });
  const parsed = JSON.parse(output.toString()) as { devices: Record<string, Device[]> };
  for (const devices of Object.values(parsed.devices)) {
    const device = devices.find(candidate => candidate.udid === udid);
    if (device) return device.state;
  }
  return 'Unknown';
}

function sleep(seconds: number) {
  execFileSync('sleep', [String(seconds)]);
}

function bootSimulator(udid: string) {
  if (simulatorState(udid) !== 'Booted') {
    console.log(`Booting simulator ${udid}`);
    tryRun('xcrun', ['simctl', 'boot', udid], { stdio: 'pipe' });
  }

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (simulatorState(udid) === 'Booted') {
      sleep(3);
      return;
    }
    sleep(2);
  }
  throw new Error(`Simulator ${udid} did not boot within 60 seconds`);
}

function buildApp(udid: string) {
  console.log(`Building BlabApp for simulator ${udid}`);
  run('xcodebuild', [
    '-project',
    path.join(ROOT_DIR, 'iOS/Blab.xcodeproj'),
    '-scheme',
    'BlabApp',
    '-destination',
    `id=${udid}`,
    '-derivedDataPath',
    DERIVED_DATA,
    'ONLY_ACTIVE_ARCH=YES',
    'build',
  ]);
}

function launchAndCapture(udid: string, env: Record<string, string>, outPath: string) {
  tryRun('xcrun', ['simctl', 'terminate', udid, BUNDLE_ID], { stdio: 'pipe' });
  console.log(`Capturing ${env.BLAB_FORCE_COLOR_SCHEME}/${env.BLAB_IOS_SCREENSHOT_TARGET}`);
  const childEnv = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [`SIMCTL_CHILD_${key}`, value])
  );
  run('xcrun', [
    'simctl',
    'launch',
    '--terminate-running-process',
    udid,
    BUNDLE_ID,
  ], { env: childEnv });
  sleep(Number(process.env.IOS_SCREENSHOT_SETTLE_SECONDS ?? 8));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  run('xcrun', ['simctl', 'io', udid, 'screenshot', outPath]);
}

test.describe('Landing Page iOS Screenshots', () => {
  test.skip(!process.env.LIVEKIT_URL, 'Landing screenshots require LiveKit for voice channel setup');

  test('generate iOS screenshots', async ({ request }) => {
    test.setTimeout(900000);
    const seed = await seedLandingServer(request);
    const commonEnv = {
      BLAB_IOS_SCREENSHOT_MODE: '1',
      BLAB_IOS_SCREENSHOT_SERVER_URL: iosServerUrl(),
      BLAB_IOS_SCREENSHOT_SERVER_NAME: 'Blab Arcade',
      BLAB_IOS_SCREENSHOT_TOKEN: seed.users.alice.token,
      BLAB_IOS_SCREENSHOT_USERNAME: seed.users.alice.user.username,
      BLAB_IOS_SCREENSHOT_USER_ID: seed.users.alice.user.id,
      BLAB_IOS_SCREENSHOT_SERVER_ICON_URL: seed.serverIconUrl,
      BLAB_IOS_SCREENSHOT_GENERAL_ROOM_ID: seed.rooms.general.id,
      BLAB_IOS_SCREENSHOT_DM_ROOM_ID: seed.dm.room.id,
      BLAB_IOS_SCREENSHOT_VOICE_ROOM_ID: seed.rooms.voiceLounge.id,
      BLAB_IOS_SCREENSHOT_VOICE_COMPANION: seed.users.john.user.username,
    };

    const udid = resolveSimulatorUDID();
    const targets = selectedValues('IOS_SCREENSHOT_TARGETS', SCREENSHOTS, SCREENSHOTS) as ScreenshotName[];
    const themes = selectedValues('IOS_SCREENSHOT_THEMES', THEMES, THEMES) as ThemeName[];
    console.log(`Generating iOS screenshots: targets=${targets.join(',')} themes=${themes.join(',')}`);

    bootSimulator(udid);
    if (process.env.IOS_SCREENSHOT_SKIP_BUILD !== '1') {
      buildApp(udid);
    }
    const appPath = path.join(DERIVED_DATA, 'Build/Products/Debug-iphonesimulator/BlabApp.app');
    tryRun('xcrun', ['simctl', 'terminate', udid, BUNDLE_ID], { stdio: 'pipe' });
    tryRun('xcrun', ['simctl', 'uninstall', udid, BUNDLE_ID], { stdio: 'pipe' });
    run('xcrun', ['simctl', 'install', udid, appPath]);

    for (const theme of themes) {
      for (const screenshot of targets) {
        const env = {
          ...commonEnv,
          BLAB_FORCE_COLOR_SCHEME: theme,
          BLAB_IOS_SCREENSHOT_TARGET: screenshot,
          ...(screenshot === 'login' ? { BLAB_IOS_SCREENSHOT_EMPTY_SERVER_LIST: '1' } : {}),
        };
        const outPath = path.join(OUT_DIR, 'ios', theme, `${screenshot}.png`);
        launchAndCapture(udid, env, outPath);
      }
    }
  });
});
