"use client";
import {
  useState,
  useEffect,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import { Play, Eye, EyeOff } from "lucide-react";
import type { Member } from "@/lib/policy";

export async function account(action: string, data: object = {}, id = "") {
  const r = await fetch("/api/auth/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-testmate-user": id },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(25000),
  });
  const result = await r.json();
  if (!r.ok)
    throw Object.assign(Error(result.error || "Please try again."), {
      status: r.status,
    });
  return result;
}
function Password({ label = "Password", field = "password", fresh = false }) {
  const [shown, toggle] = useState(false);
  return (
    <div className="pw">
      <label htmlFor={field}>{label}</label>
      <div>
        <input
          id={field}
          name={field}
          type={shown ? "text" : "password"}
          required
          autoComplete={fresh ? "new-password" : "current-password"}
          maxLength={512}
        />
        <button
          type="button"
          className="icon"
          aria-label={(shown ? "Hide " : "Show ") + label.toLowerCase()}
          aria-pressed={shown}
          onClick={() => toggle(!shown)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}
function NewPassword() {
  return (
    <>
      <Password fresh label="New password" />
      <small>Use at least 15 characters. Spaces and symbols are welcome.</small>
      <Password fresh field="confirm" label="Confirm password" />
    </>
  );
}
function values(form: HTMLFormElement) {
  const { name, email, password, current, confirm, remember } =
    Object.fromEntries(new FormData(form));
  if (
    confirm !== undefined &&
    (password !== confirm || [...String(password)].length < 15)
  ) {
    form
      .querySelector<HTMLInputElement>(
        password !== confirm ? "#confirm" : "#password",
      )
      ?.focus();
    throw Error(
      password !== confirm
        ? "Passwords must match."
        : "Use at least 15 characters.",
    );
  }
  return { name, email, password, current, remember: !!remember };
}
function announce() {
  const bus = new BroadcastChannel("tm-auth");
  bus.postMessage("changed");
  bus.close();
}
export async function signOut(id: string) {
  await account("logout", {}, id);
  announce();
  location.replace("/");
}
type LinkData = {
  purpose: string;
  ticket: string;
  email?: string;
  name?: string;
};
export function Gate({
  children,
}: {
  children: (user: Member, expire: () => void) => ReactNode;
}) {
  const [user, set] = useState<Member>(),
    [ready, show] = useState(false),
    [link, update] = useState<LinkData>(),
    [error, warn] = useState(""),
    [expiry, until] = useState(0);
  const id = user?.id;
  const expire = () => {
    set(undefined);
    warn("Your session ended. Sign in again to continue.");
  };
  useEffect(() => {
    let alive = true;
    async function start() {
      try {
        const params = new URLSearchParams(location.hash.slice(1));
        const purpose = params.has("activate")
          ? "activate"
          : params.has("reset")
            ? "reset"
            : "";
        const ticket = params.get(purpose) || "";
        if (purpose) {
          history.replaceState(null, "", location.pathname);
          update({ purpose, ticket });
        }
        const result = await account("session").catch((e) => {
          if (e.status !== 401) throw e;
        });
        if (!alive) return;
        if (result) {
          set(result.user);
          until(result.expires);
        } else if (purpose) {
          const details = await account("inspect", { purpose, ticket });
          if (alive) update({ purpose, ticket, ...details });
        }
      } catch (e) {
        if (alive) warn((e as Error).message);
      } finally {
        if (alive) show(true);
      }
    }
    const timer = setTimeout(start, 0);
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    const bus = new BroadcastChannel("tm-auth");
    bus.onmessage = () => location.reload();
    const navigate = () => {
      if (/^#(activate|reset)=/.test(location.hash)) location.reload();
    };
    window.addEventListener("hashchange", navigate);
    window.addEventListener("pageshow", restore);
    return () => {
      alive = false;
      clearTimeout(timer);
      bus.close();
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("hashchange", navigate);
    };
  }, []);
  useEffect(() => {
    if (!id) return;
    let stopped = false,
      last = Date.now();
    async function check(touch = false) {
      if (touch && Date.now() - last < 61000) return;
      if (touch) last = Date.now();
      try {
        const data = await account(touch ? "touch" : "session", {}, id);
        if (stopped) return;
        if (data.user.id !== id) return location.reload();
        until(data.expires);
        if (!touch) set(data.user);
      } catch (e) {
        if (
          !stopped &&
          ((e as { status?: number }).status === 401 || Date.now() >= expiry)
        )
          expire();
      }
    }
    const activity = () => void check(true),
      focus = () => void check();
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    window.addEventListener("focus", focus);
    const timer = setTimeout(focus, Math.max(0, expiry - Date.now() + 500));
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
      window.removeEventListener("focus", focus);
    };
  }, [id, expiry]);
  if (!ready)
    return (
      <main className="login">
        <p>Opening TestMate…</p>
      </main>
    );
  if (user && !link) return children(user, expire);
  return (
    <main className="login">
      <section className="panel stack">
        <div className="login-brand">
          <span>
            <Play fill="currentColor" />
          </span>{" "}
          TestMate
        </div>
        {user && link ? (
          <>
            <h1>Switch accounts</h1>
            <p>
              Signed in as {user.email}. Sign out to continue with the email
              link.
            </p>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await account("logout", {}, user.id);
                  announce();
                  location.replace("/#" + link.purpose + "=" + link.ticket);
                } catch {
                  warn("Unable to sign out. Try again.");
                }
              }}
            >
              Sign out and continue
            </button>
            <button onClick={() => location.replace("/")}>
              Return to dashboard
            </button>
            {error && <p role="alert">{error}</p>}
          </>
        ) : (
          <SignIn link={link} initial={error} />
        )}
      </section>
    </main>
  );
}
function SignIn({ link, initial }: { link?: LinkData; initial: string }) {
  const [mode, select] = useState(link?.purpose || "login"),
    [error, warn] = useState(initial),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false);
  const login = mode === "login",
    forgot = mode === "forgot",
    activate = mode === "activate";
  const pass = useRef<HTMLFormElement>(null);
  function change(next: string) {
    select(next);
    warn("");
    tell("");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    wait(true);
    warn("");
    tell("");
    try {
      const data = values(e.currentTarget);
      await account(mode, { ...data, ticket: link?.ticket });
      if (login) {
        announce();
        location.reload();
        return;
      }
      change("login");
      tell(
        forgot
          ? "If this account is eligible, we'll send a reset link."
          : activate
            ? "Account activated. Sign in to continue."
            : "Password updated. Sign in again.",
      );
    } catch (e) {
      warn((e as Error).message || "Connection failed. Try again.");
      if (login) {
        const input =
          pass.current?.querySelector<HTMLInputElement>("#password");
        if (input) {
          input.value = "";
          input.focus();
        }
      }
    } finally {
      wait(false);
    }
  }
  const title = login
    ? "Welcome back"
    : forgot
      ? "Forgot password?"
      : activate
        ? "Activate account"
        : "Reset password";
  return (
    <>
      <div>
        <h1>{title}</h1>
        <p>
          {login
            ? "Sign in to your TestMate workspace."
            : forgot
              ? "Enter your account email to request a reset link."
              : link?.email}
        </p>
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {(login || forgot || link?.email) && (
        <form key={mode} ref={pass} className="stack" onSubmit={submit}>
          {(login || forgot) && (
            <label>
              Email address
              <input
                type="email"
                autoComplete="username"
                name="email"
                defaultValue={link?.email}
                placeholder="name@company.com"
                required
                maxLength={254}
              />
            </label>
          )}
          {activate && (
            <label>
              Display name
              <input
                name="name"
                required
                maxLength={100}
                autoComplete="name"
                defaultValue={link?.name}
              />
            </label>
          )}
          {login ? (
            <>
              <Password />
              <div className="row">
                <label className="remember">
                  <input name="remember" type="checkbox" />
                  Remember me
                </label>
                <button
                  type="button"
                  className="textlink"
                  onClick={() => change("forgot")}
                >
                  Forgot password?
                </button>
              </div>
              <small>
                Stay signed in for up to 7 days. Leave unchecked on shared
                devices.
              </small>
            </>
          ) : (
            !forgot && <NewPassword />
          )}
          <button className="primary" disabled={busy}>
            {busy
              ? login
                ? "Signing in…"
                : "Please wait…"
              : login
                ? "Sign in"
                : forgot
                  ? "Send reset link"
                  : title}
          </button>
        </form>
      )}
      {login ? (
        <small>Need access? Contact your team administrator.</small>
      ) : (
        <button className="textlink" onClick={() => change("login")}>
          Back to sign in
        </button>
      )}
      {mode === "reset" && !link?.email && (
        <button className="secondary" onClick={() => change("forgot")}>
          Request another reset link
        </button>
      )}
    </>
  );
}
export function Profile({ user }: { user: Member }) {
  const [security, change] = useState(false),
    [busy, wait] = useState(false),
    [message, tell] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    try {
      await account(
        security ? "change" : "profile",
        values(e.currentTarget),
        user.id,
      );
      if (security) {
        announce();
        location.replace("/");
        return;
      }
      tell("Profile saved.");
      window.dispatchEvent(new Event("focus"));
    } catch (e) {
      tell((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <form key={String(security)} className="panel pad stack" onSubmit={save}>
      <h2>{security ? "Security" : "Profile"}</h2>
      {security ? (
        <>
          <Password label="Current password" field="current" />
          <NewPassword />
          <small>Changing your password signs you out on all devices.</small>
        </>
      ) : (
        <>
          <label>
            Display name
            <input
              required
              maxLength={100}
              defaultValue={user.name}
              name="name"
            />
          </label>
          <p>
            {user.email} · {user.role}
          </p>
          <small>
            Last sign-in ·{" "}
            {user.lastLogin
              ? new Date(user.lastLogin).toLocaleString()
              : "Never"}
          </small>
        </>
      )}
      {message && <p role="status">{message}</p>}
      <div className="actions">
        <button className="primary" disabled={busy}>
          {security ? "Update password" : "Save profile"}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            change(!security);
            tell("");
          }}
        >
          {security ? "Back to profile" : "Change password"}
        </button>
      </div>
    </form>
  );
}
