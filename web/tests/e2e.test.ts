import { strict as assert } from "node:assert";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { project, requireDemo } from "../scripts/operator";

const exec = promisify(execFile);
function loopback(value: string | undefined, key: string) {
  if (!value) throw new Error(`Set ${key} to the running local test service.`);
  const url = new URL(value);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), `${key} must be loopback`);
  return url.origin;
}

class FixtureBrowser {
  readonly session: string;
  readonly origin: string;
  readonly apiOrigin: string;

  constructor(session: string, origin: string, apiOrigin: string) {
    this.session = session;
    this.origin = origin;
    this.apiOrigin = apiOrigin;
  }

  async command(...args: string[]) {
    try {
      const output = (await exec("camoufox-browser", [`-s=${this.session}`, "--raw", ...args],
        { timeout: 70_000, maxBuffer: 1024 * 1024 })).stdout.trim();
      if (/^### Error\b/m.test(output)) throw new Error("Browser action failed.");
      return output;
    } catch {
      // Arguments may include the in-memory verification code.
      throw new Error(`Browser command ${args[0]} failed for ${this.session}.`);
    }
  }

  async continueWithInstagram(profile = 'invited', inspectMap = false) {
    await this.command("run-code", `async page => {
      const resolved = page.waitForResponse(r => r.url() === ${JSON.stringify(this.apiOrigin + "/api/instagram/resolve")} && r.request().method() === 'POST', {timeout:20000});
      // Simulate only the external consent screen. Our API still handles the actual
      // code exchange, Graph lookup, ticket verification and Supabase account link.
      await page.route('https://www.instagram.com/oauth/authorize**', async route => {
        const url = route.request().url();
        const state = /[?&]state=(instagram\\.[0-9a-f]{64})(?:&|$)/.exec(url);
        if (!state || !url.includes('client_id=100000000000000') || url.includes('force_reauth')) {
          await route.abort();
          return;
        }
        await route.fulfill({ status:302, headers:{
          location:${JSON.stringify(this.apiOrigin + `/__fixture/instagram-return?code=synthetic-browser-consent-${profile}&state=`)} + state[1]
        },body:'' });
      });
      await page.getByRole('button',{name:'Continue with Instagram',exact:true}).click();
      if (!(await resolved).ok()) throw new Error('The synthetic Instagram identity could not be resolved.');
      await page.getByRole('heading',{name:'Your creator map'}).waitFor({timeout:20000});
      ${inspectMap ? `
        await page.getByRole('button',{name:'@synthetic.builds',exact:true}).click({timeout:20000});
        await page.getByRole('heading',{name:'Synthetic Builds',exact:true}).waitFor();
        await page.getByText('Both document how they build student projects.',{exact:true}).waitFor();
      ` : ''}
      await page.getByRole('button',{name:/^Continue(?: to profile)?$/}).click();
    }`);
  }

  async login(index: number | string, mail: string, invitationUrl?: string, instagramProfile?: string) {
    const user = typeof index === "number" ? `creator${index}` : index;
    const mailbox = `${mail}/api/v1/search?query=${encodeURIComponent("to:" + user + "@example.test")}`;
    const list = async () => {
      const response = await fetch(mailbox);
      assert.ok(response.ok, "The local mail capture must be reachable.");
      return (await response.json()).messages as { ID: string }[];
    };
    const previous = new Set((await list()).map(row => row.ID));
    if (invitationUrl) assert.equal(new URL(invitationUrl).origin, this.origin);
    await this.command("open", invitationUrl || this.origin + (instagramProfile ? "/" : "/sign-in"));
    if (invitationUrl) {
      await this.command("resize", "375", "812");
      await this.command("run-code", `async page => {
        await page.getByRole('button',{name:'Continue with Instagram',exact:true}).waitFor({state:'visible'});
        const appLink = page.getByRole('link',{name:'Open invitation in the mobile app'});
        await appLink.waitFor({state:'visible'});
        if ((await appLink.getAttribute('href')) !== 'stanconnect:/' + await page.evaluate(() => location.pathname)) {
          throw new Error('Native invitation path differs from the browser invitation.');
        }
      }`);
    }
    if (invitationUrl || instagramProfile) {
      await this.continueWithInstagram(instagramProfile, instagramProfile === 'group-a');
      if (!invitationUrl) {
        await this.command("run-code", `async page => {
          await page.getByRole('heading',{name:'Tell us what you make.'}).waitFor({timeout:20000});
          if (await page.locator('input[type=email]').count()) throw new Error('Instagram onboarding asked for an email.');
        }`);
        assert.equal((await this.data<{hasVerifiedEmail:boolean}>("/me")).hasVerifiedEmail, false);
        return;
      }
      await this.command("run-code", `async page => {
        await page.getByRole('heading',{name:'Verify your invitation address'}).waitFor({timeout:20000});
      }`);
    }
    const previousUser = invitationUrl ? (await this.data<{userId:string}>("/me")).userId : undefined;
    await this.command("run-code", `async page => {
      await page.locator('input[type=email]').fill(${JSON.stringify(user + "@example.test")}, {timeout:45000});
    }`);
    const sendCode = () => this.command("run-code", `async page => {
      const delivery = page.waitForResponse(r => r.url().includes(${JSON.stringify(invitationUrl ? '/auth/v1/user' : '/auth/v1/otp')}) && r.request().method() === ${JSON.stringify(invitationUrl ? 'PUT' : 'POST')});
      await page.getByRole('button',{name:${JSON.stringify(invitationUrl ? 'Send verification code' : 'Send sign-in link')}}).click();
      return (await delivery).status();
    }`);
    let sent = Number(await sendCode());
    if (sent === 429) {
      // Seeding uses a GoTrue magic link for each fixture member. The first
      // emailed sign-in can fall inside the local project's one-minute cooldown.
      await delay(60_000);
      sent = Number(await sendCode());
    }
    assert.ok(sent >= 200 && sent < 300, `The local email request returned ${sent}.`);
    // A recovery email is confirmed with a six-digit code. Signing in uses the magic link, back to this origin.
    const find = (body: string) => invitationUrl
      ? body.match(/\b\d{6,8}\b/)?.[0]
      : body.match(/href="([^"]*\/auth\/callback\?token_hash=[^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
    let found;
    for (let i = 0; i < 60 && !found; i++) {
      const message = (await list()).find(row => !previous.has(row.ID));
      if (message) {
        const body = await (await fetch(`${mail}/api/v1/message/${message.ID}`)).json();
        found = find(String(invitationUrl ? body.Text || body.HTML : body.HTML || body.Text || ""));
      }
      if (!found) await delay(500);
    }
    assert.ok(found, invitationUrl ? "A numeric code must arrive in the isolated inbox." : "A sign-in link must arrive in the isolated inbox.");
    if (invitationUrl) {
      await this.command("run-code", `async page => {
        await page.locator('input[autocomplete=one-time-code]').fill(${JSON.stringify(found)});
        await page.getByRole('button',{name:'Verify and continue'}).click();
      }`);
    } else {
      assert.equal(new URL(found).origin, this.origin);
      await this.command("open", found);
    }
    await this.command("run-code", `async page => {
      await page.waitForFunction(() => Object.keys(localStorage).some(k => k.endsWith('-auth-token') && JSON.parse(localStorage[k])?.user?.email_confirmed_at));
    }`);
    if (previousUser) {
      const verified = await this.data<{userId:string;hasVerifiedEmail:boolean}>("/me");
      assert.equal(verified.userId, previousUser);
      assert.equal(verified.hasVerifiedEmail, true);
    }
  }

  async completeProfile(name: string) {
    await this.command("run-code", `async page => {
      await page.locator('[name=displayName]').fill(${JSON.stringify(name)});
      await page.locator('[name=city]').fill('Toronto');
      await page.locator('[name=stage]').selectOption('emerging');
      await page.locator('[name=bio]').fill('Synthetic test data. I make short developer videos.');
      await page.locator('[name=nicheTags]').fill('technology');
      await page.locator('[name=strengthTags]').fill('editing');
      await page.locator('[name=needTags]').fill('sound');
      await page.locator('[name=cardShare]').check();
      await page.getByRole('button',{name:'Complete profile',exact:true}).click();
    }`);
  }

  async data<T>(path: string, method = "GET", body?: unknown, expected = 200) {
    const script = `async () => {
      const k=Object.keys(localStorage).find(k => k.endsWith('-auth-token'));
      const session=JSON.parse(localStorage.getItem(k));
      const res=await fetch(${JSON.stringify(this.apiOrigin + "/api" + path)}, {
        method:${JSON.stringify(method)},
        headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
        body:${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))}
      });
      return {status:res.status,body:await res.json()};
    }`;
    const output = JSON.parse(await this.command("eval", script));
    if (expected === 200) {
      assert.ok(output.status >= 200 && output.status < 300, `${method} ${path}: ${output.status} ${output.body?.error?.code || ""}`);
    } else assert.equal(output.status, expected, `${method} ${path}`);
    return output.body.data as T;
  }

  async pressMutation(button: string, path: string) {
    const url = this.apiOrigin + "/api" + path;
    await this.command("run-code", `async page => {
      const response = page.waitForResponse(r => r.url() === ${JSON.stringify(url)} && r.request().method() === 'POST');
      await page.getByRole('button', {name:${JSON.stringify(button)},exact:true}).click({timeout:30000});
      if (!(await response).ok()) throw new Error('The displayed action failed.');
    }`);
  }
}

test("independent verified creators accept, message and confirm a local coffee", { timeout: 360_000 }, async () => {
  requireDemo();
  assert.ok(project().local, "E2E runs on a disposable local project.");
  const origin = loopback(process.env.STANCONNECT_E2E_ORIGIN, "STANCONNECT_E2E_ORIGIN");
  const api = loopback(process.env.EXPO_PUBLIC_STANCONNECT_API_URL, "EXPO_PUBLIC_STANCONNECT_API_URL");
  const mail = loopback(process.env.STANCONNECT_TEST_MAIL_URL, "STANCONNECT_TEST_MAIL_URL");
  const sessions = [1,2,3,8].map(i => new FixtureBrowser(`stan-e2e-${process.pid}-${i}`, origin, api));
  const [a,b,other,curator] = sessions;
  try {
    // Each profile is different. Creator 8 is the actual recorded fixture sponsor of 1 and 2.
    await Promise.all(sessions.map((browser,index) => browser.login([1,2,3,8][index], mail)));
    const { circle, venues } = await curator.data<{circle:{id:string; isDemo:boolean}; venues:{id:string}[]}>("/curator/overview");
    assert.ok(circle.isDemo && venues.length, "Run the isolated seed first.");
    const slot = Math.ceil((Date.now() + 2 * 3600_000) / 900_000) * 900_000;
    const instant = (n: number) => new Date(n).toISOString();
    const cutoff = Date.now() + 20_000;
    const round = await curator.data<{id:string}>("/curator/rounds", "POST", {
      circleId: circle.id, optInCutoff: instant(cutoff), startsAt: instant(slot), endsAt: instant(slot + 3 * 3600_000),
    });
    const entry = { expectedVersion:0, intents:["conversation"], slots:[instant(slot),instant(slot + 3600_000)],
      venueIds:[venues[0].id], shareConsent:true };
    await Promise.all([a,b].map(owner => owner.data(`/rounds/${round.id}/entry`, "PUT", entry)));
    await delay(Math.max(10, cutoff - Date.now() + 500));
    const run = await curator.data<{matchIds:string[]}>(`/curator/rounds/${round.id}/run`, "POST", { kind:"initial" });
    assert.equal(run.matchIds.length, 1);
    const match = "/matches/" + run.matchIds[0];
    const read = (browser: FixtureBrowser) => browser.data<{
      context:{label:string}; status:string; version:number; currentVersion:number; scheduledVersion:number|null;
      brief:{result:{reasons:unknown[]}}; ownApproved:boolean;
    }>(match);
    const initial = await read(a);
    assert.match(initial.context.label, /Both invited by Test creator 8/);
    assert.equal(initial.brief.result.reasons.length, 3);
    await other.data(match, "GET", undefined, 404);
    await other.data(match + "/messages", "GET", undefined, 404);
    for (const owner of [a,b]) {
      await owner.command("goto", origin + match);
      await owner.pressMutation("Accept introduction", match + "/respond");
    }
    const planning = await read(a);
    assert.equal(planning.status, "planning");
    await a.data(match + "/approve", "POST", { expectedVersion:planning.currentVersion });
    await b.data(match + "/proposals", "POST", { expectedVersion:planning.currentVersion, venueId:venues[0].id, slotStart:instant(slot + 3600_000) });
    await a.data(match + "/approve", "POST", { expectedVersion:planning.currentVersion }, 409);
    const edited = await read(a);
    assert.equal(edited.ownApproved, false);
    for (const owner of [a,b]) {
      await owner.command("goto", origin + match);
      await owner.pressMutation("Approve plan v" + edited.currentVersion, match + "/approve");
    }
    await a.command("run-code", "async page => await page.locator('textarea[name=message]').fill('Looking forward to our coffee.')");
    await a.pressMutation("Send", match + "/messages");
    await b.command("run-code", "async page => await page.getByText('Looking forward to our coffee.',{exact:true}).waitFor({timeout:20000})");
    const message = { text:"See you at the synthetic café.", clientMessageId:crypto.randomUUID() };
    for (let i=0; i<2; i++) await a.data(match + "/messages", "POST", message);
    const messages = await b.data<{messages:{text:string}[]}>(match + "/messages");
    assert.equal(messages.messages.filter(m => m.text === message.text).length, 1);
    for (const owner of [a,b]) {
      await owner.command("goto", origin + match);
      await owner.command("run-code", `async page => {
        await page.getByText(${JSON.stringify(message.text)}, {exact:true}).first().waitFor({timeout:30000});
        await page.reload();
        await page.getByText(${JSON.stringify(message.text)}, {exact:true}).first().waitFor({timeout:30000});
      }`);
      const final = await read(owner);
      assert.equal(final.status, "scheduled");
      assert.equal(final.scheduledVersion, edited.currentVersion);
    }
    await b.command("resize", "375", "812");
    assert.equal(await b.command("eval", "() => document.documentElement.scrollWidth <= innerWidth"), "true");
  } finally {
    await Promise.allSettled(sessions.map(browser => browser.command("close")));
  }
});

test("a new creator joins through Instagram and a personal invitation, then signs in again", { timeout: 180_000 }, async () => {
  requireDemo();
  assert.ok(project().local);
  const origin = loopback(process.env.STANCONNECT_E2E_ORIGIN, "STANCONNECT_E2E_ORIGIN");
  const api = loopback(process.env.EXPO_PUBLIC_STANCONNECT_API_URL, "EXPO_PUBLIC_STANCONNECT_API_URL");
  const mail = loopback(process.env.STANCONNECT_TEST_MAIL_URL, "STANCONNECT_TEST_MAIL_URL");
  const sponsor = new FixtureBrowser(`stan-invite-${process.pid}-s`, origin, api);
  const guest = new FixtureBrowser(`stan-invite-${process.pid}-g`, origin, api);
  const returning = new FixtureBrowser(`stan-invite-${process.pid}-return`, origin, api);
  try {
    await sponsor.login(5, mail);
    const { circle } = await sponsor.data<{circle:{id:string;isDemo:boolean}}>("/me");
    assert.ok(circle.isDemo);
    const user = "guest-" + crypto.randomUUID().slice(0,8);
    const { link } = await sponsor.data<{link:string}>("/invites","POST",{
      circleId:circle.id, recipientEmail:user + "@example.test", knows:true, attributionConsent:true,
    });
    await guest.login(user, mail, link);
    await guest.command("run-code", `async page => {
      await page.getByRole('checkbox',{name:/I know Test creator 5/}).check();
      await page.getByRole('button',{name:'Complete your profile'}).click();
      await page.locator('[name=displayName]').fill('Synthetic onboarding guest');
      await page.locator('[name=stage]').selectOption('emerging');
      await page.locator('[name=bio]').fill('Synthetic test data. I make short films.');
      await page.locator('[name=nicheTags]').fill('film');
      await page.locator('[name=strengthTags]').fill('editing');
      await page.locator('[name=needTags]').fill('sound');
      await page.locator('[name=cardShare]').check();
      const city = page.locator('[name=city]');
      if (await city.inputValue()) throw new Error('New profiles prefill a city.');
      await page.getByRole('button',{name:'Complete profile',exact:true}).click();
      await page.getByText('Enter the city where you’re based.',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Save draft',exact:true}).click();
      await page.getByText('Draft saved.',{exact:true}).waitFor();
      await page.reload();
      await page.locator('[name=city]').fill('Mississauga');
      await page.getByRole('button',{name:'Complete profile',exact:true}).click();
      await page.getByRole('checkbox',{name:/I know Test creator 5/}).check();
    }`);
    await guest.pressMutation("Join circle","/invites/redeem");
    await guest.command("run-code",`async page => {
      const members = page.getByRole('heading',{name:'Creators in your circle'});
      await members.waitFor({timeout:15000});
      await page.waitForURL('**/circle');
      await page.reload();
      await members.waitFor({timeout:15000});
    }`);
    const { userId, membership, instagramHandle, profile } = await guest.data<{
      userId:string; membership:{status:string;path:string}; instagramHandle:string; profile:{city:string};
    }>("/me");
    assert.equal(instagramHandle,"stan.invited.creator");
    assert.equal(membership.status,"admitted");
    assert.equal(membership.path,"invited");
    assert.equal(profile.city, "Mississauga");
    await returning.command("open", origin);
    await returning.continueWithInstagram();
    await returning.command("run-code", "async page => { await page.getByRole('heading',{name:'Creators in your circle'}).waitFor({timeout:15000}); }");
    assert.equal((await returning.data<{userId:string}>("/me")).userId, userId);
  } finally {
    await Promise.allSettled([sponsor,guest,returning].map(browser => browser.command("close")));
  }
});

test("Instagram onboarding puts creators who pick the same creator first in one group and invites their guest into it", { timeout: 360_000 }, async () => {
  requireDemo();
  assert.ok(project().local, "E2E runs on a disposable local project.");
  const origin = loopback(process.env.STANCONNECT_E2E_ORIGIN, "STANCONNECT_E2E_ORIGIN");
  const api = loopback(process.env.EXPO_PUBLIC_STANCONNECT_API_URL, "EXPO_PUBLIC_STANCONNECT_API_URL");
  const mail = loopback(process.env.STANCONNECT_TEST_MAIL_URL, "STANCONNECT_TEST_MAIL_URL");
  const sessions = ['a', 'b', 'guest'].map(id => new FixtureBrowser(`stan-placement-${process.pid}-${id}`, origin, api));
  const [first, second, guest] = sessions;
  const suffix = crypto.randomUUID().slice(0, 8);
  const guestEmail = 'stan-group-guest-' + suffix;
  const heading = "page.getByRole('heading',{name:'@synthetic.tech creator group'})";

  async function place(browser: FixtureBrowser, inspirations: string, reload = false) {
    await browser.command("run-code", `async page => {
      const search = page.getByTestId('inspo-search');
      await search.fill(${JSON.stringify(inspirations)});
      await search.press('Enter');
    }`);
    await browser.pressMutation("Continue", "/me/placement");
    await browser.command("run-code", `async page => {
      ${reload ? 'await page.reload();' : ''}
      await ${heading}.waitFor({timeout:30000});
    }`);
  }

  try {
    await first.login('stan-group-a-' + suffix, mail, undefined, 'group-a');
    await first.completeProfile('Synthetic group creator A');
    await place(first, '@Synthetic.Tech', true);
    const { circle, membership } = await first.data<{ circle: { id: string };
      membership: { path: string; inviteAllowance: number; inspirationHandle: string } }>("/me");
    assert.equal(membership.path, 'stanley');
    assert.equal(membership.inviteAllowance, 2);
    assert.equal(membership.inspirationHandle, 'synthetic.tech');

    await second.login('stan-group-b-' + suffix, mail, undefined, 'group-b');
    await second.completeProfile('Synthetic group creator B');
    // The first pick is the home group, so B shares A's group and follows the other one.
    await place(second, 'https://www.instagram.com/synthetic.tech/, @other.creator');
    await second.command("run-code", `async page => {
      await page.getByRole('heading',{name:'Creators in your group'}).waitFor({timeout:15000});
      await page.getByRole('heading',{name:'Synthetic group creator A'}).waitFor({timeout:15000});
      if (await page.getByRole('heading',{name:'Test creator 3',exact:true}).count()) throw new Error('Unrelated profile shown in group.');
    }`);

    const { link } = await first.data<{ link: string }>("/invites", "POST", {
      circleId: circle.id, recipientEmail: guestEmail + "@example.test", knows: true, attributionConsent: true,
    });
    await guest.login(guestEmail, mail, link, 'group-guest');
    await guest.command("run-code", `async page => {
      await page.getByText(/invited you to the @synthetic[.]tech creator group/).waitFor({timeout:15000});
      await page.getByRole('checkbox',{name:/I know Synthetic group creator A/}).check();
      await page.getByRole('button',{name:'Complete your profile'}).click();
    }`);
    await guest.completeProfile('Synthetic group guest');
    await guest.command("run-code", `async page => {
      await page.getByRole('checkbox',{name:/I know Synthetic group creator A/}).check();
    }`);
    await guest.pressMutation("Join group", "/invites/redeem");
    await guest.command("run-code", `async page => {
      await ${heading}.waitFor({timeout:15000});
      await page.getByRole('heading',{name:'Synthetic group creator B'}).waitFor({timeout:15000});
    }`);
    const joined = await guest.data<{ membership: { path: string; inviteAllowance: number; inspirationHandle: string } }>("/me");
    assert.equal(joined.membership.path, 'invited');
    assert.equal(joined.membership.inviteAllowance, 2);
    assert.equal(joined.membership.inspirationHandle, 'synthetic.tech');
    const quota = await first.data<{ allowance: { used: number; available: number } }>("/invites");
    assert.equal(quota.allowance.used, 1);
    assert.equal(quota.allowance.available, 1);
  } finally {
    await Promise.allSettled(sessions.map(browser => browser.command("close")));
  }
});
