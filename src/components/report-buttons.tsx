"use client";
import { useState } from "react";
import { usePortal, type Run } from "./portal-shell";
import { download, numberOf } from "./metrics";
// A sandboxed srcdoc has an opaque origin. Allure's router updates history
// with a URL even when staying on the same page. Keep hash navigation local.
const adapter =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src data: blob:; worker-src blob:;\"><script>for(const method of ['replaceState','pushState']){const native=history[method].bind(history);history[method]=(state,title,url)=>{try{native(state,title,url)}catch{native(state,title);if(url&&String(url).includes('#'))location.hash=String(url).split('#')[1]}}}</script>";
export function ReportButtons({
  run,
  small = false,
}: {
  run: Run;
  small?: boolean;
}) {
  const { fetchReport, now, config } = usePortal();
  const [message, set] = useState("");
  const status =
    run.expires && run.expires <= now
      ? "Expired"
      : run.report ||
        (["PASSED", "FAILED", "INTERRUPTED"].includes(run.status)
          ? "Unavailable"
          : "Pending");
  async function show(save: boolean) {
    const win = save ? null : window.open("about:blank", "_blank");
    if (!save && !win) {
      set("Allow pop-ups to view Allure.");
      return;
    }
    if (win) {
      win.opener = null;
      win.document.title = "Allure · " + numberOf(run);
      win.document.body.textContent = "Loading private report…";
    }
    set("Loading…");
    try {
      const html = await fetchReport(run.id);
      if (save)
        download(
          numberOf(run) + "-allure.html",
          new Blob([html], { type: "text/html" }),
        );
      else if (win && !win.closed) {
        const frame = win.document.createElement("iframe");
        frame.title = "Allure report";
        frame.setAttribute("sandbox", "allow-scripts allow-downloads");
        frame.style.cssText =
          "position:fixed;inset:0;border:0;width:100%;height:100%";
        frame.srcdoc = /<head[^>]*>/i.test(html)
          ? html.replace(/<head[^>]*>/i, (m) => m + adapter)
          : adapter + html;
        win.document.body.replaceChildren(frame);
      }
      set("");
    } catch {
      win?.close();
      set("Report unavailable. Refresh and try again.");
    }
  }
  if (!config.rights?.includes("reports"))
    return <small>Report access restricted</small>;
  return status !== "Available" ? (
    <small>Allure · {status}</small>
  ) : (
    <div className="tools">
      <button
        className={small ? "link" : "primary"}
        disabled={message === "Loading…"}
        onClick={() => show(false)}
      >
        {small ? "Allure ↗" : "View Allure report ↗"}
      </button>
      {!small && (
        <button className="secondary" onClick={() => show(true)}>
          Download HTML
        </button>
      )}
      {message && <small role="status">{message}</small>}
    </div>
  );
}
