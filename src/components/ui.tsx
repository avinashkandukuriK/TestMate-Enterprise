"use client";
import { useState, type ReactNode } from "react";
import { Check, Copy, LockKeyhole, Monitor, ShieldCheck } from "lucide-react";
import { usePortal } from "./portal-shell";
import {
  environments,
  type ExecutionRequest,
  type BrowserProject,
  type TestEnvironment,
} from "@/lib/execution-contract";
import { active, choices, limit, normalize } from "@/lib/policy";
import { suites, projects, setSuite, setProject } from "@/lib/portal-data";

export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </div>
  );
}
export function CopyText({
  text,
  label = "Copy",
}: {
  text: string;
  label?: string;
}) {
  const [copied, setCopied] = useState("");
  const [failed, setFailed] = useState(false);
  return (
    <div className="snippet">
      <code>{text}</code>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setFailed(false);
            setCopied(text);
            setTimeout(() => setCopied(""), 1800);
          } catch {
            setFailed(true);
          }
        }}
      >
        {copied === text ? (
          <>
            <Check />
            Copied
          </>
        ) : (
          <>
            <Copy />
            Copy
          </>
        )}
      </button>
      {failed && (
        <small role="alert">
          Clipboard unavailable. Select the text to copy it manually.
        </small>
      )}
    </div>
  );
}

export function Connection({ description }: { description: string }) {
  const { open, error } = usePortal();
  return (
    <div className="empty">
      <div className="diagram" aria-hidden="true">
        <Monitor />
        <i />
        <span>
          <LockKeyhole />
        </span>
        <i />
        <ShieldCheck />
      </div>
      <h3>Connect to your workspace</h3>
      <p>{description}</p>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <button className="primary" onClick={open}>
        Retry
      </button>
    </div>
  );
}
export function Fields({
  value: request,
  onChange,
  hidden = false,
}: {
  value: ExecutionRequest;
  hidden?: boolean;
  onChange: (value: ExecutionRequest) => void;
}) {
  const { config } = usePortal();
  const v = normalize(config, request);
  const set = (next: ExecutionRequest) => onChange(normalize(config, next));
  return (
    <>
      <label>
        Test suite
        <select
          value={v.grep}
          onChange={(e) => set(setSuite(v, e.target.value))}
        >
          {suites
            .filter(
              (s) =>
                s.tag !== "@web" &&
                choices(config, v.environment, s.tag).length,
            )
            .map((s) => (
              <option key={s.tag} value={s.tag}>
                {s.name} ({s.tag})
              </option>
            ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Environment
          <select
            value={v.environment}
            onChange={(e) =>
              set({ ...v, environment: e.target.value as TestEnvironment })
            }
          >
            {environments
              .filter((key) => active(config.profiles[key]))
              .map((key) => (
                <option value={key} key={key}>
                  {key.toUpperCase()}
                </option>
              ))}
          </select>
        </label>
        {v.grep !== "@api" && (
          <label>
            Browser / API
            <select
              value={v.project}
              onChange={(e) =>
                set(setProject(v, e.target.value as BrowserProject))
              }
            >
              {choices(config, v.environment, v.grep).map((key) => (
                <option key={key} value={key}>
                  {projects[key]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="pair">
        <label>
          Parallel workers
          <select
            value={v.workers}
            onChange={(e) => set({ ...v, workers: Number(e.target.value) })}
          >
            {Array.from({ length: limit(config, v.environment) }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        {v.project === "api" || v.grep === "@api" ? (
          <p className="hint">API tests run without a browser.</p>
        ) : hidden ? (
          <p className="hint">
            The browser is hidden on GitHub. To watch it, choose Local.
          </p>
        ) : (
          <label className="toggle">
            Headless browser
            <input
              type="checkbox"
              role="switch"
              checked={v.headless}
              onChange={(e) => set({ ...v, headless: e.target.checked })}
            />
          </label>
        )}
      </div>
    </>
  );
}
