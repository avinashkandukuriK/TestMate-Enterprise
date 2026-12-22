"use client";
import { useState } from "react";
import { KeyRound, SlidersHorizontal } from "lucide-react";
import { initial } from "@/lib/portal-data";
import { Heading, Fields } from "@/components/ui";
import { usePortal } from "@/components/portal-shell";

function Defaults({
  message,
  setMessage,
}: {
  message: string;
  setMessage: (message: string) => void;
}) {
  const { defaults, save } = usePortal();
  const [values, setValues] = useState(defaults);

  function commit(next: typeof values) {
    try {
      save(next);
      setValues(next);
      setMessage("Defaults saved on this browser.");
    } catch {
      setMessage(
        "Browser storage unavailable. Allow site storage to save defaults.",
      );
    }
  }
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>
          <SlidersHorizontal />
          Run defaults
        </h2>
      </div>
      <form
        className="pad stack"
        onSubmit={(e) => {
          e.preventDefault();
          commit(values);
        }}
      >
        <Fields
          value={values}
          onChange={(v) => {
            setValues(v);
            setMessage("");
          }}
        />
        <div className="actions">
          <button className="primary">Save defaults</button>
          <button
            className="secondary"
            type="button"
            onClick={() => commit(initial)}
          >
            Restore defaults
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
  );
}

export default function Settings() {
  const [message, setMessage] = useState("");
  const {
    connected,
    open,
    disconnect,
    defaults,
    sending,
    display,
    setDisplay,
  } = usePortal();
  const [feedback, notify] = useState("");
  function change(next: typeof display) {
    try {
      localStorage.setItem("tm.view", JSON.stringify(next));
      setDisplay(next);
      notify("Display preferences saved.");
    } catch {
      notify("Browser storage unavailable.");
    }
  }
  return (
    <>
      <Heading
        title="Settings"
        description="Saving defaults updates the dashboard on this browser. Existing runs are unchanged."
      />
      <div className="dashboard">
        <Defaults
          message={message}
          setMessage={setMessage}
          key={JSON.stringify(defaults)}
        />
        <div className="stack">
          <section className="panel pad stack">
            <h2>General</h2>
            <label>
              Time zone
              <select
                value={display.zone}
                onChange={(e) => change({ ...display, zone: e.target.value })}
              >
                {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
            <label>
              Date format
              <select
                value={display.locale}
                onChange={(e) => change({ ...display, locale: e.target.value })}
              >
                <option value="en-US">Month day, year · 12 hour</option>
                <option value="en-GB">Day month year · 24 hour</option>
              </select>
            </label>
            <label className="toggle">
              Compact tables
              <input
                type="checkbox"
                checked={display.compact}
                onChange={(e) =>
                  change({ ...display, compact: e.target.checked })
                }
              />
            </label>
            <small role="status">{feedback}</small>
          </section>
          <section className="panel pad stack">
            <h2>
              <KeyRound />
              Operator access
            </h2>
            <p>
              {connected
                ? "Connected for this session. Disconnecting clears the token and history from this page."
                : "Connect to submit tests and view execution history. Your operator token is never saved in browser storage."}
            </p>
            <div>
              <button
                className="secondary"
                disabled={sending}
                onClick={connected ? disconnect : open}
              >
                {connected ? "Disconnect operator" : "Connect with token"}
              </button>
            </div>
          </section>
          <section className="panel pad stack">
            <h2>Data retention</h2>
            <p>
              Private history and reports are kept for up to 10 days. Hosted
              reports can expire earlier. Preferences stay in this browser.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
