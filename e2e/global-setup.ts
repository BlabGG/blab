/**
 * Playwright global setup – creates the admin user (user_1) before any tests
 * run.  user_1 is auto-assigned the Super Admin role on signup, so its token
 * can be used for any privileged API call.
 *
 * The credentials are stored in a JSON file that helpers/api.ts reads.
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const API_BASE = 'http://localhost:8091';
export const ADMIN_FILE = path.join(__dirname, '.tmp', 'admin.json');
const DB_PATH = path.join(__dirname, '.tmp', 'test.db');

/**
 * Purge accumulated test data so the sidebar stays small and tests remain
 * fast.  Uses sqlite3 CLI directly — WAL mode allows concurrent access while
 * the server is running.
 */
function cleanupTestData() {
  if (!fs.existsSync(DB_PATH)) return;
  try {
    execSync(
      `sqlite3 "${DB_PATH}" "` +
        `PRAGMA foreign_keys = OFF; ` +
        `DELETE FROM reactions; ` +
        `DELETE FROM mentions; ` +
        `DELETE FROM read_positions; ` +
        `DELETE FROM messages; ` +
        `DELETE FROM volume_prefs; ` +
        `DELETE FROM push_subscriptions; ` +
        `DELETE FROM conversation_members; ` +
        `DELETE FROM rooms; ` +
        `DELETE FROM role_members; ` +
        `DELETE FROM roles WHERE is_system = 0; ` +
        `DELETE FROM emojis; ` +
        `DELETE FROM users WHERE username != 'e2e_admin'; ` +
        // Keep the three built-in categories (Text, Voice, DMs)
        `DELETE FROM categories WHERE id NOT IN ('cat_text','cat_voice','cat_dm'); ` +
        `PRAGMA foreign_keys = ON; ` +
        `VACUUM;"`,
      { timeout: 5_000 }
    );
  } catch {
    // Non-fatal — tests will still work, just slower with stale data
  }
}

function ensureAdminPrivileges(userId: string) {
  if (!fs.existsSync(DB_PATH)) return;
  try {
    execSync(
      `sqlite3 "${DB_PATH}" "` +
        `INSERT OR IGNORE INTO role_members (role_id, user_id) ` +
        `SELECT id, '${userId}' FROM roles ` +
        `WHERE is_system = 1 AND IFNULL(is_everyone, 0) = 0 LIMIT 1;"`,
      { timeout: 5_000 }
    );
  } catch {
    // Non-fatal — some API tests may fail without admin permissions
  }
}

export default async function globalSetup() {
  cleanupTestData();

  const dir = path.dirname(ADMIN_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  let token: string;
  let userId: string;

  const signupRes = await fetch(`${API_BASE}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'e2e_admin',
      password: 'adminpass123',
      rememberMe: true,
    }),
  });

  if (signupRes.ok) {
    const data = await signupRes.json();
    token = data.token;
    userId = data.user.id;
  } else {
    // Admin already exists (reused server) – log in instead
    const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'e2e_admin',
        password: 'adminpass123',
        rememberMe: true,
      }),
    });
    if (!loginRes.ok) {
      const body = await loginRes.text();
      throw new Error(`Admin login failed (${loginRes.status}): ${body}`);
    }
    const data = await loginRes.json();
    token = data.token;
    userId = data.user.id;
  }

  ensureAdminPrivileges(userId);

  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ token, userId }));
}
