import { useState } from "react";
import { saveProfile, type Session } from "./auth-client";

export function WalletProfile({ session, onSave }: {
  session: Session;
  onSave: (session: Session) => void;
}) {
  const [message, setMessage] = useState("");
  return (
    <form className="wallet-profile" onSubmit={async (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setMessage("Saving…");
      try {
        onSave(await saveProfile(session, String(data.get("name")), String(data.get("avatar"))));
        setMessage("Saved");
      } catch {
        setMessage("Unable to save. Check your session.");
      }
    }}>
      <small>Signed in · Testnet</small>
      <label>Display name
        <input name="name" defaultValue={session.display_name} maxLength={48} placeholder="Optional" />
      </label>
      <label>Avatar{" "}
        <select name="avatar" defaultValue={session.avatar}>
          <option value="">None</option>
          {["🌙", "🪐", "🚀", "⭐"].map((icon) => <option key={icon}>{icon}</option>)}
        </select>
      </label>
      <button>Save profile</button>
      <span role="status">{message}</span>
    </form>
  );
}
