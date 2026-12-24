// Also collects runs that finished on GitHub while the portal was off.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { watchGithub } = await import("./lib/github-watch");
    watchGithub();
  }
}
