import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { audioTime, expectPlaying, storedPosition } from './helpers';
import { serveDist } from './staticServer';

const FIXTURE = fileURLToPath(new URL('../fixtures/tone-90s.mp3', import.meta.url));
const DIR = 'dist-e2e-sync'; // built by `npm run build:e2e-sync` (points at the fake host below)
const HOST = 'https://bookbybook-e2e.supabase.co';

interface Row {
  kind: string;
  key: string;
  hlc: string;
  deleted: boolean;
  data: unknown;
  server_seq: number;
}

/**
 * A stand-in for Supabase Auth + the two SQL functions in supabase/migrations,
 * with the same rules: one account, last writer (highest HLC) wins, server sequence cursor.
 */
class FakeSupabase {
  rows = new Map<string, Row>();
  seq = 0;
  readonly user = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'leitora@example.com',
    aud: 'authenticated',
    role: 'authenticated',
  };
  readonly password = 'senha-forte-123';

  async install(context: BrowserContext) {
    await context.route(`${HOST}/**`, (route) => this.handle(route));
  }

  private session() {
    return {
      access_token: 'fake-access-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'fake-refresh-token',
      user: this.user,
    };
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      });
    if (req.method() === 'OPTIONS') return json(200, {});
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
      return body.email === this.user.email && body.password === this.password
        ? json(200, this.session())
        : json(400, {
            error: 'invalid_grant',
            error_description: 'Invalid login credentials',
            code: 'invalid_credentials',
            msg: 'Invalid login credentials',
          });
    }
    if (url.pathname === '/auth/v1/user') return json(200, this.user);
    if (url.pathname === '/rest/v1/rpc/push_records') {
      if (req.headers().authorization !== 'Bearer fake-access-token')
        return json(401, { message: 'not signed in' });
      let accepted = 0;
      for (const r of body.records as Omit<Row, 'server_seq'>[]) {
        const id = `${r.kind}:${r.key}`;
        const current = this.rows.get(id);
        if (current && !(r.hlc > current.hlc)) continue;
        this.rows.set(id, { ...r, server_seq: ++this.seq });
        accepted++;
      }
      return json(200, accepted);
    }
    if (url.pathname === '/rest/v1/rpc/pull_records') {
      const cursor = Number(body.cursor ?? 0);
      const rows = [...this.rows.values()]
        .filter((r) => r.server_seq > cursor)
        .sort((a, b) => a.server_seq - b.server_seq);
      return json(200, rows.slice(0, Number(body.max_rows)));
    }
    return json(404, { message: `not faked: ${url.pathname}` });
  }
}

async function signIn(page: Page, supabase: FakeSupabase) {
  await page.getByRole('navigation').getByRole('link', { name: 'Configurações' }).click();
  const section = page.getByRole('region', { name: 'Sincronização entre aparelhos' });
  await section.getByRole('textbox', { name: 'E-mail' }).fill(supabase.user.email);
  await section.getByLabel('Senha').fill(supabase.password);
  await section.getByRole('button', { name: 'Entrar' }).click();
  await expect(section).toContainText(`Conectado como ${supabase.user.email}`);
  await expect(section.getByRole('status')).toContainText('Sincronizado');
  return section;
}

test.skip(!existsSync(DIR), `run "npm run build:e2e-sync" first`);

test('progress made on one device continues on another (fake Supabase)', async ({ browser }) => {
  const supabase = new FakeSupabase();
  const server = await serveDist(0, DIR);
  const audio = { name: 'Synthetic Tone.mp3', mimeType: 'audio/mpeg', buffer: await readFile(FIXTURE) };

  // Phone: wrong password first, then sign in; listen to ~30 s and pause.
  const phoneContext = await browser.newContext({ locale: 'pt-BR' });
  await supabase.install(phoneContext);
  const phone = await phoneContext.newPage();
  await phone.goto(server.url);
  await phone.getByTestId('import-input').setInputFiles(audio);
  await phone.getByRole('navigation').getByRole('link', { name: 'Configurações' }).click();
  const section = phone.getByRole('region', { name: 'Sincronização entre aparelhos' });
  await section.getByRole('textbox', { name: 'E-mail' }).fill(supabase.user.email);
  await section.getByLabel('Senha').fill('errada');
  await section.getByRole('button', { name: 'Entrar' }).click();
  await expect(section.getByRole('alert')).toContainText('Invalid login credentials');
  await signIn(phone, supabase);

  await phone.getByRole('navigation').getByRole('link', { name: 'Biblioteca' }).click();
  await phone.getByRole('button', { name: 'Ouvir' }).click();
  await expectPlaying(phone);
  await phone.getByRole('button', { name: 'Avançar 30 segundos' }).click();
  await expect.poll(() => audioTime(phone)).toBeGreaterThanOrEqual(30);
  await phone.getByTestId('play-toggle').click();
  await expect.poll(() => storedPosition(phone)).toBeGreaterThanOrEqual(30);
  const saved = (await storedPosition(phone))!;
  await phone.getByRole('navigation').getByRole('link', { name: 'Configurações' }).click();
  await section.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect
    .poll(() => [...supabase.rows.values()].map((r) => r.kind), { timeout: 10_000 })
    .toContain('playback');
  // Only small JSON records reached the server: no audio.
  expect(JSON.stringify([...supabase.rows.values()]).length).toBeLessThan(2_000);

  // Tablet: same file imported, signs in, and continues where the phone stopped.
  const tabletContext = await browser.newContext({ locale: 'pt-BR' });
  await supabase.install(tabletContext);
  const tablet = await tabletContext.newPage();
  await tablet.goto(server.url);
  await tablet.getByTestId('import-input').setInputFiles(audio);
  await expect(tablet.getByTestId('book-progress')).toHaveText('Não iniciado');
  await signIn(tablet, supabase);
  await tablet.getByRole('navigation').getByRole('link', { name: 'Biblioteca' }).click();
  await expect(tablet.getByTestId('book-progress')).toContainText('· 0:3');
  await tablet.getByRole('button', { name: 'Continuar' }).click();
  await expectPlaying(tablet);
  expect(await audioTime(tablet)).toBeGreaterThanOrEqual(saved - 2.5);
  await tablet.getByTestId('play-toggle').click();

  // The phone jumps ahead while the tablet has the book open: the tablet asks before moving.
  await phone.getByRole('navigation').getByRole('link', { name: 'Biblioteca' }).click();
  await phone.getByRole('button', { name: 'Continuar' }).click();
  await expectPlaying(phone);
  await phone.getByRole('button', { name: 'Avançar 30 segundos' }).click();
  await expect.poll(() => audioTime(phone)).toBeGreaterThanOrEqual(60);
  await phone.getByTestId('play-toggle').click();
  await expect.poll(() => storedPosition(phone)).toBeGreaterThanOrEqual(60);
  await phone.getByRole('navigation').getByRole('link', { name: 'Configurações' }).click();
  await section.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(section.getByRole('status')).toContainText('Sincronizado');

  const tabletAt = await audioTime(tablet);
  await tablet.getByRole('navigation').getByRole('link', { name: 'Configurações' }).click();
  await tablet.getByRole('button', { name: 'Sincronizar agora' }).click();
  const offer = tablet.getByRole('status').filter({ hasText: 'Em outro aparelho você parou em' });
  await expect(offer).toContainText('1:0');
  expect(Math.abs((await audioTime(tablet)) - tabletAt)).toBeLessThan(1); // not moved without asking
  await offer.getByRole('button', { name: 'Ir para lá' }).click();
  await expect.poll(() => audioTime(tablet)).toBeGreaterThanOrEqual(59);

  await phoneContext.close();
  await tabletContext.close();
  await server.close();
});
