"use client";

import { chain, label } from "./network";
import { useImperativeHandle, useState, useEffect, useRef } from "react";

import {
  assertWallet,
  signIn,
  currentSession,
  logout,
  type Session,
} from "./auth-client";
import { Avatar, SignInView, type Provider } from "./sign-in";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronDown,
  LayoutDashboard,
  Settings,
  Copy,
  Check,
  LogOut,
  RefreshCw,
  X,
  UserRound,
} from "lucide-react";

let kitPromise: Promise<typeof import("@stellar-wallets-kit/kit")> | undefined;

// Initialize Stellar Wallets Kit
export async function initializeWalletKit() {
  if (!kitPromise) {
    kitPromise = Promise.all([
      import("@stellar-wallets-kit/kit"),
      import("@stellar-wallets-kit/kit/modules/utils"),
    ])
      .then(([kit, modules]) => {
        kit.StellarWalletsKit.init({
          modules: modules.defaultModules(),
          network: chain.passphrase as typeof kit.Networks.TESTNET,

          theme: {
            ...kit.SwkAppDarkTheme,
            primary: "#e8e8e8",
          },
        });

        return kit;
      })
      .catch((error) => {
        kitPromise = undefined;
        throw error;
      });
  }

  return kitPromise;
}

export default function WalletControl({
  ref,
  address,
  setAddress,
  session,
  setSession,
}: {
  ref: React.Ref<{ open: () => void }>;
  session: Session | null;
  setSession: React.Dispatch<React.SetStateAction<Session | null>>;
  address: string;
  setAddress: (value: string) => void;
}) {
  const [balance, setBalance] = useState("");
  const [loading, setLoading] = useState(false);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [error, setError] = useState("");
  const [balanceError, setBalanceError] = useState("");
  const [copied, setCopied] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const dialog = useRef<HTMLDialogElement>(null);

  const identity = session?.account === address ? session : null;

  async function signOut() {
    const active = session ?? (await currentSession());
    if (active) await logout(active);
    setSession(null);
  }

  const [providers, setProviders] = useState<Provider[]>();
  const [connecting, setConnecting] = useState<Provider>();
  const [verifying, setVerifying] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [provider, setProvider] = useState("");
  const revision = useRef(0);

  async function discover() {
    setError("");
    setProviders(undefined);
    try {
      const { StellarWalletsKit: kit } = await initializeWalletKit();
      const wallets = await kit.refreshSupportedWallets();
      setProviders(wallets);
    } catch {
      setProviders([]);
      setError("Could not load wallets. Please try again.");
    }
  }

  function open() {
    setWelcome(false);
    setError("");
    if (!address && !connecting) void discover();
    dialog.current?.showModal();
  }
  useImperativeHandle(ref, () => ({ open }));

  async function connectWallet(wallet: Provider) {
    setConnecting(wallet);
    setError("");
    try {
      const { StellarWalletsKit: kit } = await initializeWalletKit();
      kit.setWallet(wallet.id);
      const result = await kit.fetchAddress();
      if (!result.address) throw Error();
      setAddress(result.address);
      setProvider(wallet.name);
    } catch {
      setError(
        "Connection cancelled or unavailable. Choose a wallet to retry.",
      );
    } finally {
      setConnecting(undefined);
    }
  }

  async function verify() {
    const change = revision.current;
    setVerifying(true);
    setError("");
    try {
      const { StellarWalletsKit: kit } = await initializeWalletKit();
      const verified = await signIn(kit, address);
      if (revision.current !== change) {
        await logout(verified);
        throw Error("Wallet changed. Please sign in again.");
      }
      setSession(verified);
      setWelcome(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Verification cancelled. Try again.",
      );
    } finally {
      setVerifying(false);
    }
  }

  // Disconnect Wallet
  async function disconnectWallet(switching = false) {
    try {
      setLoading(true);

      const { StellarWalletsKit } = await initializeWalletKit();

      await signOut();
      await StellarWalletsKit.disconnect();

      if (switching) void discover();
      else dialog.current?.close();
      setAddress("");
      setBalance("");
      setError("");
      setCopied(false);
    } catch {
      setError("Unable to disconnect wallet.");
    } finally {
      setLoading(false);
    }
  }

  // Listen for wallet changes
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function setupWallet() {
      try {
        const { StellarWalletsKit, KitEventType } = await initializeWalletKit();

        if (!active) return;

        const initial = revision.current + 1;
        unsubscribe = StellarWalletsKit.on(
          KitEventType.STATE_UPDATED,
          (event) => {
            if (!active) return;
            const change = ++revision.current;
            const next = event.payload.address ?? "";
            setProvider(
              next ? StellarWalletsKit.selectedModule.productName : "",
            );
            setAddress(next);
            setSession(null);
            currentSession()
              .then(async (saved) => {
                if (!active || change !== revision.current || !saved) return;
                // The kit emits one initial snapshot. Every later change revokes
                // the previous session, even if the wallet quickly switches back.
                if (
                  change > initial ||
                  saved.account !== next ||
                  event.payload.networkPassphrase !== chain.passphrase
                ) {
                  await logout(saved);
                } else {
                  try {
                    await assertWallet(StellarWalletsKit, saved.account);
                    if (active && change === revision.current)
                      setSession(saved);
                  } catch {
                    await logout(saved);
                  }
                }
              })
              .catch(() => {
                if (active)
                  setError(
                    "Could not verify the wallet session. Reconnect and retry.",
                  );
              });
          },
        );
      } catch {
        if (active) setError("Wallet initialization failed.");
      }
    }

    setupWallet();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [setAddress, setSession]);

  // Check live wallet changes on focus and adapters that do not emit events.
  useEffect(() => {
    if (!identity) return;
    let active = true;
    const expiry = window.setTimeout(
      () => setSession(null),
      Math.max(0, identity.expires_at * 1000 - Date.now()),
    );
    async function check(saved: Session) {
      try {
        const { StellarWalletsKit } = await initializeWalletKit();
        await assertWallet(StellarWalletsKit, saved.account);
      } catch {
        if (!active) return;
        setSession(null);
        await logout(saved).catch(() =>
          setError("Sign-out failed. Please reconnect and retry."),
        );
        return;
      }
      const latest = await currentSession().catch(() => undefined);
      if (active && latest !== undefined && latest?.csrf !== saved.csrf)
        setSession(null);
    }
    const refresh = () => void check(identity);
    const interval = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearTimeout(expiry);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [identity, setSession]);

  // Fetch XLM balance
  useEffect(() => {
    if (!address) return;

    const controller = new AbortController();

    async function fetchBalance() {
      try {
        setBalanceLoading(true);
        setBalanceError("");
        setBalance("");

        const response = await fetch(
          `${chain.horizon}/accounts/${encodeURIComponent(address)}`,
          {
            signal: controller.signal,
            cache: "no-store",
          },
        );

        if (response.status === 404) {
          setBalanceError("Account is not funded on Stellar Testnet.");
          return;
        }

        if (!response.ok) {
          throw new Error("Balance request failed");
        }

        const data = await response.json();

        const nativeBalance = data.balances.find(
          (asset: { asset_type: string; balance: string }) =>
            asset.asset_type === "native",
        );

        if (!controller.signal.aborted) {
          setBalance(nativeBalance?.balance ?? "0");
        }
      } catch {
        if (!controller.signal.aborted) {
          setBalanceError("Unable to fetch balance.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setBalanceLoading(false);
        }
      }
    }

    fetchBalance();

    return () => controller.abort();
  }, [address, refresh]);

  // Copy wallet address
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setError("Unable to copy address.");
    }
  }

  const shortAddress = address.slice(0, 5) + "…" + address.slice(-4);
  return (
    <div className="wallet">
      <button
        className="btn"
        aria-haspopup="dialog"
        aria-label={identity ? "Open wallet " + shortAddress : "Sign in"}
        onClick={open}
      >
        {identity ? (
          <>
            <Avatar session={identity} />
            <span className="accountName">
              {identity.display_name?.trim() || "My Account"}
            </span>
            <ChevronDown />
          </>
        ) : (
          <>
            Sign in <ArrowUpRight />
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        className="walletDialog"
        aria-labelledby="walletTitle"
        onClose={() => {
          setError("");
          setCopied(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="walletContent">
          <button
            className="walletClose"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          {!identity || welcome ? (
            <SignInView
              {...{
                identity,
                address,
                shortAddress,
                provider,
                providers,
                connecting,
                verifying,
                loading,
                verify,
                discover,
                connectWallet,
                copied,
                copyAddress,
              }}
              switchWallet={() => disconnectWallet(true)}
              close={() => dialog.current?.close()}
            />
          ) : (
            <>
              <div className="walletHeading">
                <h2 id="walletTitle">
                  <Avatar session={identity} />{" "}
                  {identity.display_name || "My wallet"}
                </h2>
              </div>
              <div className="walletBalance">
                <small>{label}</small>
                <strong aria-live="polite">
                  {balanceLoading
                    ? "Refreshing…"
                    : balanceError || balance + " XLM"}
                </strong>
                <button
                  onClick={copyAddress}
                  aria-label="Copy address"
                  title={address}
                >
                  {copied ? <Check /> : <Copy />}
                  {copied ? "Copied" : shortAddress}
                </button>
              </div>
              <div className="walletActions">
                <button
                  disabled={balanceLoading}
                  onClick={() => setRefresh((r) => r + 1)}
                >
                  <RefreshCw />
                  Refresh
                </button>
                <Link
                  className="secondary"
                  href="/dashboard/profile"
                  onClick={() => dialog.current?.close()}
                >
                  <UserRound />
                  Profile
                </Link>
                <Link
                  className="secondary"
                  href="/dashboard"
                  onClick={() => dialog.current?.close()}
                >
                  <LayoutDashboard />
                  Dashboard
                </Link>
                <Link
                  className="secondary"
                  href="/dashboard/settings"
                  onClick={() => dialog.current?.close()}
                >
                  <Settings />
                  Settings
                </Link>

                <button
                  onClick={() =>
                    signOut()
                      .then(() => dialog.current?.close())
                      .catch(() => setError("Sign-out failed. Please retry."))
                  }
                >
                  Sign out
                </button>
                <button disabled={loading} onClick={() => disconnectWallet()}>
                  <LogOut />
                  Disconnect
                </button>
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </dialog>
      {error && (
        <button className="walletError" onClick={() => setError("")}>
          {error} ×
        </button>
      )}
    </div>
  );
}
