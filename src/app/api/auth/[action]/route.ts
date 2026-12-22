import { portfolio } from "@/lib/project-admin";
import { init } from "@/lib/portfolio";
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import {
  origin,
  current,
  load,
  persist,
  publicUser,
  digest,
  equal,
  PolicyError,
  cookieName,
  type Account,
  type Snapshot,
} from "@/lib/workspace-store";
import { roles, type Role } from "@/lib/policy";
import { send } from "@/lib/account-mail";
export const runtime = "nodejs";
const minute = 60000,
  hour = 60 * minute,
  day = 24 * hour;
const secret = () => randomBytes(32).toString("base64url");
function fail(message: string, status = 400): never {
  throw new PolicyError(message, status);
}
function reply(data: object = {}, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function cookie(value: string, remember = false) {
  const res = reply();
  res.cookies.set(cookieName(), value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: cookieName().startsWith("__Host"),
    maxAge: !value ? 0 : remember ? 604800 : undefined,
  });
  return res;
}
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
async function matches(password: string, hash?: string) {
  const [salt, value] = (hash || secret() + ":" + "0".repeat(128)).split(":");
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, Buffer.from(value, "hex")) && !!hash;
}
async function encode(password: string) {
  if ([...password].length < 15 || password.length > 512)
    fail("Use at least 15 characters and at most 512 UTF-16 units.");
  const salt = secret();
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
function address(email: string) {
  if (
    email.length > 254 ||
    !/^[-a-z0-9._+]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
  )
    fail("Enter a valid email address.");
  return email;
}
function issue(m: Account, purpose: "activate" | "reset") {
  const key = secret();
  m.link = {
    purpose,
    hash: digest(key),
    until: Date.now() + (purpose === "activate" ? day : 30 * minute),
  };
  return key;
}
function clean(s: Snapshot) {
  const c = s.config,
    now = Date.now();
  for (const m of c.members) {
    if (m.digest !== undefined) {
      if (m.role === "QA Engineer") m.legacySuiteAccess = true;
      delete m.digest;
      m.joined = false;
    }
    if (m.link && m.link.until <= now) delete m.link;
    m.sessions = m.sessions?.filter(
      (t) => t.expires > now && t.seen + t.idle > now,
    );
  }
  for (const [key, v] of Object.entries(c.limits || {}))
    if (v.until <= now) delete c.limits![key];
}
// Reserve a slot before expensive password work. Concurrent attempts must
// win a conditional write before proceeding.
async function limit(
  req: Request,
  s: Snapshot,
  group: string,
  account: string,
) {
  const ip = process.env.VERCEL
    ? req.headers.get("x-vercel-forwarded-for") ||
      req.headers.get("x-forwarded-for") ||
      "unknown"
    : "local";
  const limits = (s.config.limits ??= {});
  for (const [key, max] of [
    ["source:" + ip, 60],
    ["account:" + group + account, group === "forgot" ? 4 : 10],
  ] as const) {
    const bucket = (limits[digest(key)] ??= {
      count: 0,
      until: Date.now() + 10 * minute,
    });
    if (++bucket.count > max)
      fail("Too many attempts. Please wait ten minutes.", 429);
  }
  await persist(s, s.config.revision, true);
  const fresh = await load();
  clean(fresh);
  return fresh;
}
function later(email: string, kind: "reset" | "changed", key?: string) {
  after(async () => {
    try {
      await send(email, kind, key);
    } catch {
      console.error("TestMate account email delivery failed");
    }
  });
}
async function handle(req: Request, action: string) {
  origin(req);
  if (req.headers.has("authorization")) fail("Sign in required.", 401);
  const raw = await req.text();
  if (raw.length > 8192) fail("Invalid form.");
  const body = JSON.parse(raw);
  if (!body || typeof body !== "object") fail("Invalid form.");
  const field = (key: string): string =>
    typeof body[key] === "string" ? body[key] : "";
  let s = await load();
  clean(s);
  const email = field("email").trim().toLowerCase(),
    password = field("password"),
    ticket = field("ticket");
  const name = () => {
    const n = field("name").trim();
    return n && n.length <= 100 ? n : fail("Enter a display name.");
  };
  if (
    [
      "login",
      "forgot",
      "change",
      "activate",
      "reset",
      "bootstrap",
      "invite",
      "resend",
      "send-reset",
    ].includes(action)
  ) {
    if (
      action === "bootstrap" &&
      !equal(process.env.TESTMATE_SETUP_SECRET, field("secret"))
    )
      fail("Setup unavailable.", 403);
    const actor = current(req, s)?.user;
    if (["invite", "change", "resend", "send-reset"].includes(action)) {
      if (!actor || req.headers.get("x-testmate-user") !== actor.id)
        fail("Sign in required.", 401);
      if (action !== "change" && actor.role !== "Team Admin")
        fail("Team Admin access required.", 403);
    }
    s = await limit(
      req,
      s,
      action,
      ["login", "forgot", "invite"].includes(action)
        ? email
        : action === "change"
          ? actor!.id
          : action === "bootstrap"
            ? "setup"
            : action === "reset" || action === "activate"
              ? digest(ticket)
              : field("id"),
    );
  }
  const c = s.config,
    now = Date.now(),
    save = (membership = false) => persist(s, c.revision, !membership);
  const active = current(req, s);
  const find = (value: string) =>
    c.members.find((m) => m.email.trim().toLowerCase() === value);
  if (action === "logout") {
    if (active && active.user.id !== req.headers.get("x-testmate-user"))
      fail("Account changed.", 401);
    if (active) {
      active.user.sessions = active.user.sessions?.filter(
        (v) => v !== active.session,
      );
      await save();
    }
    return cookie("");
  }
  if (action === "login") {
    const m = find(email);
    if (!(await matches(password, m?.passwordHash)) || !m || m.disabled)
      fail("We couldn't sign you in. Check your email and password.", 401);
    const remember = body.remember === true,
      value = secret();
    if (active)
      active.user.sessions = active.user.sessions?.filter(
        (t) => t !== active.session,
      );
    m.lastLogin = now;
    m.sessions = [
      ...(m.sessions || []).slice(-9),
      {
        hash: digest(value),
        expires: now + (remember ? 7 * day : 8 * hour),
        idle: remember ? day : 30 * minute,
        seen: now,
      },
    ];
    await save();
    return cookie(value, remember);
  }
  if (action === "forgot") {
    const m = find(email);
    if (m?.passwordHash && !m.disabled) {
      const key = issue(m, "reset");
      await save();
      later(m.email, "reset", key);
    }
    return reply();
  }
  if (["inspect", "reset", "activate"].includes(action)) {
    if (active) fail("Sign out before using a link.", 409);
    const m = c.members.find((v) => v.link?.hash === digest(ticket));
    if (
      !m ||
      !m.link ||
      m.disabled ||
      m.link.until <= now ||
      m.link.purpose !== (action === "inspect" ? field("purpose") : action)
    )
      fail("This link is invalid or expired. Request a new link.");
    if (action === "inspect") return reply({ email: m.email, name: m.name });
    if (action === "activate") {
      if (m.passwordHash) fail("Account already active.");
      m.name = name();
      m.joined = true;
      if (m.role === "Team Admin") c.initialized = true;
    } else if (!m.passwordHash) fail("Activation required.");
    m.passwordHash = await encode(password);
    delete m.link;
    m.sessions = [];
    await save(true);
    if (action === "reset") later(m.email, "changed");
    return cookie("");
  }
  if (action === "bootstrap") {
    if (
      c.initialized ||
      c.members.some((m) => m.passwordHash && m.role === "Team Admin")
    )
      fail("Setup is closed.", 403);
    const target = address(
      (process.env.TESTMATE_ADMIN_EMAIL || "").trim().toLowerCase(),
    );
    let m = find(target);
    if (m?.disabled || m?.passwordHash)
      fail("Choose an eligible initial administrator.");
    if (!m) {
      m = {
        email: target,
        id: randomUUID(),
        role: "Team Admin",
        disabled: false,
        joined: false,
        name: "",
      };
      c.members.push(m);
    }
    m.role = "Team Admin";
    const key = issue(m, "activate");
    await save(true);
    await send(target, "activate", key);
    return reply();
  }
  if (!active) fail("Sign in required.", 401);
  const { user, session } = active;
  if (action !== "session" && req.headers.get("x-testmate-user") !== user.id)
    fail("Sign in again.", 401);
  if (
    req.headers.get("x-testmate-preview") &&
    action !== "session" &&
    action !== "logout"
  )
    fail("Preview is read-only.", 403);
  if (action === "portfolio")
    return reply(await portfolio(s, user, session, body));
  if (action === "session" || action === "touch") {
    if (action === "touch" && now - session.seen >= minute) {
      session.seen = now;
      await save();
    }
    return reply({
      user: publicUser(user),
      expires: Math.min(session.expires, session.seen + session.idle),
    });
  }
  if (action === "profile") {
    user.name = name();
    await save(true);
    return reply({ user: publicUser(user) });
  }
  if (action === "change") {
    if (!(await matches(field("current"), user.passwordHash)))
      fail("Current password is incorrect.");
    if (password === field("current")) fail("Choose a different password.");
    user.passwordHash = await encode(password);
    delete user.link;
    user.sessions = [];
    await save();
    later(user.email, "changed");
    return cookie("");
  }
  if (user.role !== "Team Admin") fail("Team Admin access required.", 403);
  if (body.revision !== c.revision)
    fail("Membership changed. Refresh and retry.", 409);
  const role = () =>
    roles.some((r) => r === body.role)
      ? (body.role as Role)
      : fail("Select a role.");
  if (action === "invite") {
    address(email);
    if (find(email))
      fail("Already a member. Use Manage to resend an invitation.", 409);
    const m: Account = {
      id: randomUUID(),
      name: field("name").trim().slice(0, 100),
      email,
      role: role(),
      disabled: false,
      joined: false,
    };
    c.members.push(m);
    if (body.unassigned === true)
      init(c).projects.find((p) => p.key === "main")!.assignments[m.id] = "";
    const key = issue(m, "activate");
    await save(true);
    await send(email, "activate", key);
    return reply();
  }
  const m = c.members.find((v) => v.id === field("id"));
  if (!m) fail("Member unavailable.", 404);
  switch (action) {
    case "resend":
    case "send-reset": {
      const purpose = action === "resend" ? "activate" : "reset";
      if (m.disabled || !!m.passwordHash !== (purpose === "reset"))
        fail("Invalid account status.");
      const key = issue(m, purpose);
      await save(true);
      await send(m.email, purpose, key);
      return reply();
    }
    case "remove":
      for (const p of init(c).projects) {
        delete p.assignments[m.id];
        if (p.owner === m.id) p.owner = "";
      }
      c.members = c.members.filter((v) => v !== m);
      break;
    case "revoke":
      m.sessions = [];
      delete m.link;
      break;
    case "edit":
      if (typeof body.disabled !== "boolean") fail("Invalid status.");
      if (m.role !== role()) {
        m.role = role();
        delete m.legacySuiteAccess;
        m.sessions = [];
        if (m.passwordHash) delete m.link;
      }
      m.disabled = body.disabled;
      if (m.disabled) {
        m.sessions = [];
        delete m.link;
      }
      break;
    default:
      fail("Unknown action.", 404);
  }
  if (
    !c.members.some(
      (v) => v.passwordHash && !v.disabled && v.role === "Team Admin",
    )
  )
    fail("Keep at least one active Team Admin.");
  await save(true);
  return reply();
}
export async function POST(
  req: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  try {
    return await handle(req, (await ctx.params).action);
  } catch (err) {
    if (err instanceof PolicyError)
      return reply({ error: err.message }, err.status);
    if (err instanceof SyntaxError)
      return reply({ error: "Invalid request." }, 400);
    return reply({ error: "Account service unavailable. Please retry." }, 503);
  }
}
