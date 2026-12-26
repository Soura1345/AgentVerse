"use client";
import { useAccount } from "../../shell";
export default function Settings() {
  const { options, change, sync } = useAccount();
  return (
    <section>
      <small>Preferences</small>
      <h1>Settings</h1>
      <fieldset
        className="panel settings"
        disabled={sync === "Saving…" || sync === "Loading preferences…"}
      >
        <legend>Appearance</legend>
        <div className="actions">
          {(["system", "dark", "light"] as const).map((theme) => (
            <button
              className="secondary"
              key={theme}
              aria-pressed={options.theme === theme}
              onClick={() => change({ ...options, theme })}
            >
              {theme}
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={options.reduce_motion}
            onChange={(e) =>
              change({ ...options, reduce_motion: e.target.checked })
            }
          />
          Reduce motion
        </label>
      </fieldset>
      <p role="status">{sync}</p>
    </section>
  );
}
