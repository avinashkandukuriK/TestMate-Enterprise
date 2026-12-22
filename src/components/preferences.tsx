"use client";
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { initial } from "@/lib/portal-data";
import { Fields } from "@/components/ui";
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

export function Preferences() {
  const [message, setMessage] = useState("");
  const {
    defaults,
    project,
    user,

    display,
    setDisplay,
  } = usePortal();
  const [feedback, notify] = useState("");
  function change(next: typeof display) {
    try {
      localStorage.setItem("tm.view" + user.id, JSON.stringify(next));
      setDisplay(next);
      notify("Display preferences saved.");
    } catch {
      notify("Browser storage unavailable.");
    }
  }
  return (
    <>
      <p>
        Preferences are saved in this browser. Your team’s environment and
        worker restrictions apply to each run.
      </p>
      <div className="stack">
        {project && (
          <Defaults
            message={message}
            setMessage={setMessage}
            key={JSON.stringify(defaults)}
          />
        )}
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
        </div>
      </div>
    </>
  );
}
