// Run from a trusted operator shell with the same setup secret as the server.
const { TESTMATE_ORIGIN: origin, TESTMATE_SETUP_SECRET: secret } = process.env;
if (!origin || new URL(origin).origin !== origin ||
    (!origin.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
    !secret || secret.length < 32) {
  throw Error("Set TESTMATE_ORIGIN and a unique TESTMATE_SETUP_SECRET of at least 32 characters.");
}
const response = await fetch(origin + "/api/auth/bootstrap", {
  method: "POST",
  headers: { Origin: origin, "Content-Type": "application/json" },
  body: JSON.stringify({secret}),
  redirect: "error",
  signal: AbortSignal.timeout(30000)
});
if (!response.ok) {
  console.error("Admin invitation failed.", response.status, (await response.json().catch(()=>({}))).error ?? "Check the portal configuration.");
  process.exitCode=1;
} else {
  console.log("Check the designated administrator's inbox or local development outbox. Activate within 24 hours, then remove the setup secret.");
}
