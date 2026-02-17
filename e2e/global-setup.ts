/**
 * Playwright global setup – creates the admin user (user_1) before any tests
 * run.  user_1 is auto-assigned the Super Admin role on signup, so its token
 * can be used for any privileged API call.
 *
 * The credentials are stored in a JSON file that helpers/api.ts reads.
 */

import fs from 'fs';
import path from 'path';

const API_BASE = 'http://localhost:8091';
export const ADMIN_FILE = path.join(__dirname, '.tmp', 'admin.json');

export default async function globalSetup() {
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

  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ token, userId }));
}
