// Where a request came from, used only to separate sign-in attempts.
// Forwarded headers can be forged, so read them only behind a known proxy.
export function source(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
) {
  if (env.VERCEL)
    return (
      headers.get("x-vercel-forwarded-for") ||
      headers.get("x-forwarded-for") ||
      "unknown"
    );
  if (env.TESTMATE_TRUST_PROXY !== "1") return "local";
  // The proxy appends the address it saw, so only the last entry is reliable.
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
}

// Count sign-ins per account and source, so guesses made elsewhere do not lock
// the member out. The higher account-wide cap still slows a spread-out attack.
export function attempts(
  group: string,
  account: string,
  from: string,
): [string, number][] {
  const name = "account:" + group + account;
  return [
    ["source:" + from, 60],
    ...(group === "login"
      ? ([
          [name + ":" + from, 10],
          [name, 100],
        ] as [string, number][])
      : ([[name, group === "forgot" ? 4 : 10]] as [string, number][])),
  ];
}
