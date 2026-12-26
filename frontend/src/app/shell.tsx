"use client";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { Monitor, Moon, Sun, Orbit } from "lucide-react";
import WalletControl, { initializeWalletKit } from "./wallet";
import { signIn, type Session } from "./auth-client";
import { request } from "@/services/api";
import { registry } from "./registry";
const themes = { system: Monitor, dark: Moon, light: Sun };
type Theme = keyof typeof themes;
function subscribeTheme(callback: () => void) {
  window.addEventListener("av-theme", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("av-theme", callback);
    window.removeEventListener("storage", callback);
  };
}
function readTheme(): Theme {
  try {
    const saved = localStorage.getItem("av-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Use the device setting when storage is unavailable.
  }
  return "system";
}

type Options = { theme: Theme; reduce_motion: boolean };
const Account = createContext<{
  options: Options;
  change: (next: Options) => void;
  sync: string;
  wallet: string;
  address: string;
  session: Session | null;
  verify: () => Promise<void>;
  update: (next: Session) => void;
} | null>(null);
export function useAccount() {
  const account = useContext(Account);
  if (!account) throw Error("Missing account provider");
  return account;
}
const links = [
  ["/marketplace", "Marketplace"],
  ["/playground", "Playground"],
  ["/dashboard", "Dashboard"],
  ["/creator", "Creator studio"],
  ["/docs", "Docs"],
];
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    function migrate() {
      const hash = location.hash.slice(1);
      const match = /^hire-(?:([A-Za-z0-9]+)-)?([0-9]+)$/.exec(hash);
      const target = match
        ? "/agents/" + (match[1] || "demo") + "/" + match[2] + "/hire"
        : new Map([
            ["market", "/marketplace"],
            ["creator", "/creator"],
            ["workspace", "/dashboard/tasks"],
          ]).get(hash);
      if (target) router.replace(target);
    }
    migrate();
    window.addEventListener("hashchange", migrate);
    return () => window.removeEventListener("hashchange", migrate);
  }, [router, path]);
  const [session, setSession] = useState<Session | null>(null);
  const [owner, setOwner] = useState("");
  const saved = useSyncExternalStore(
    subscribeTheme,
    readTheme,
    () => "system" as const,
  );
  const [temporary, setTemporary] = useState<Theme>();

  const identity = session?.account === owner ? session : null;
  const wallet = identity?.account || "";
  const syncWallet = registry ? wallet : "";
  const [remote, setRemote] = useState<{
    account: string;
    values?: Options;
    status: string;
  }>();
  const [motion, setMotion] = useState<boolean>();
  const localMotion = useSyncExternalStore(
    subscribeTheme,
    () => {
      try {
        return localStorage.getItem("av-motion") === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const local = {
    theme: temporary ?? saved,
    reduce_motion: motion ?? localMotion,
  };
  const current =
    syncWallet && remote?.account === syncWallet ? remote : undefined;
  const options = current?.values ?? local;
  const sync = syncWallet
    ? (current?.status ?? "Loading preferences…")
    : "Stored in this browser";
  useEffect(() => {
    if (!syncWallet) return;
    let live = true;
    request<Options>("/preferences")
      .then((values) => {
        if (live)
          setRemote({
            account: syncWallet,
            values,
            status: "Synced with wallet",
          });
      })
      .catch(() => {
        if (live)
          setRemote({
            account: syncWallet,
            status: "Could not load preferences. Try saving again.",
          });
      });
    return () => {
      live = false;
    };
  }, [syncWallet]);
  async function change(next: Options) {
    if (syncWallet) {
      setRemote({ account: syncWallet, values: next, status: "Saving…" });
      try {
        const values = await request<Options>("/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
        });
        setRemote((old) =>
          old?.account === syncWallet
            ? { account: syncWallet, values, status: "Synced with wallet" }
            : old,
        );
      } catch {
        setRemote((old) =>
          old?.account === syncWallet
            ? {
                account: syncWallet,
                values: options,
                status: "Save failed. Check your session.",
              }
            : old,
        );
      }
      return;
    }
    try {
      localStorage.setItem("av-theme", next.theme);
      localStorage.setItem("av-motion", next.reduce_motion ? "1" : "0");
      setTemporary(undefined);
      setMotion(undefined);
      window.dispatchEvent(new Event("av-theme"));
    } catch {
      setTemporary(next.theme);
      setMotion(next.reduce_motion);
    }
  }
  const theme = options.theme;
  return (
    <Account.Provider
      value={{
        options,
        change,
        sync,
        wallet,
        address: owner,
        session: identity,
        verify: async () => {
          const { StellarWalletsKit } = await initializeWalletKit();
          setSession(await signIn(StellarWalletsKit, owner));
        },
        update: (next) =>
          setSession((old) => (old?.csrf === next.csrf ? next : old)),
      }}
    >
      <div
        className="app"
        data-theme={theme}
        data-motion={options.reduce_motion ? "reduced" : "normal"}
      >
        <header>
          <div className="wrap row">
            <Link href="/" className="brand">
              <span className="mark" aria-hidden="true" />
              AgentVerse
            </Link>
            <nav aria-label="Main">
              {links.map(([href, name]) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={
                    path === href ||
                    path.startsWith(href + "/") ||
                    (href === "/marketplace" && path.startsWith("/agents/"))
                      ? "page"
                      : undefined
                  }
                >
                  {name}
                </Link>
              ))}
            </nav>
            <div className="tools">
              <div className="themes" role="group" aria-label="Color theme">
                {(Object.keys(themes) as Theme[]).map((mode) => {
                  const Icon = themes[mode];
                  return (
                    <button
                      key={mode}
                      title={mode + " theme"}
                      aria-label={mode + " theme"}
                      aria-pressed={theme === mode}
                      disabled={
                        sync === "Saving…" || sync === "Loading preferences…"
                      }
                      onClick={() => change({ ...options, theme: mode })}
                    >
                      <Icon />
                    </button>
                  );
                })}
              </div>

              <WalletControl
                session={session}
                setSession={setSession}
                address={owner}
                setAddress={setOwner}
              />
            </div>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap row">
          <span>
            <Orbit />
            {registry ? "Stellar Testnet" : "Demo · simulated payments"}
          </span>
          <div className="footlinks">
            <Link href="/about">About</Link>
            <Link href="/help">Help</Link>
            <Link href="/compare">Compare</Link>
            <Link href="/policies">Privacy, refunds and acceptable use</Link>
          </div>
        </footer>
      </div>
    </Account.Provider>
  );
}
