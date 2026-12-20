"use client";

import { useState, useEffect } from "react";

import { Wallet, Copy, Check, LogOut, RefreshCw } from "lucide-react";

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
          network: kit.Networks.TESTNET,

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
  address,
  setAddress,
}: {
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

  // Connect Wallet
  async function connectWallet() {
    try {
      setLoading(true);
      setError("");

      const { StellarWalletsKit } = await initializeWalletKit();

      const result = await StellarWalletsKit.authModal();

      if (result.address) {
        setAddress(result.address);
      }
    } catch (err) {
      console.error("Wallet connection error:", err);

      setError("Wallet connection failed or was cancelled.");
    } finally {
      setLoading(false);
    }
  }

  // Disconnect Wallet
  async function disconnectWallet() {
    try {
      setLoading(true);

      const { StellarWalletsKit } = await initializeWalletKit();

      await StellarWalletsKit.disconnect();

      setAddress("");
      setBalance("");
      setError("");
      setCopied(false);
    } catch (err) {
      console.error(err);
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

        unsubscribe = StellarWalletsKit.on(
          KitEventType.STATE_UPDATED,
          (event) => {
            if (active) {
              setAddress(event.payload.address ?? "");
            }
          },
        );
      } catch (err) {
        console.error("Wallet initialization error:", err);
      }
    }

    setupWallet();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [setAddress]);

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
          `https://horizon-testnet.stellar.org/accounts/${encodeURIComponent(address)}`,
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

  return (
    <div className="wallet">
      {address ? (
        <details>
          <summary className="btn">
            <Wallet />
            {address.slice(0, 5)}…{address.slice(-4)}
          </summary>
          <div className="panel menu">
            <small>Stellar Testnet</small>
            <h3>
              {balanceLoading
                ? "Refreshing…"
                : balanceError || balance + " XLM"}
            </h3>
            <button onClick={copyAddress}>
              {copied ? <Check /> : <Copy />}Copy address
            </button>
            <button onClick={() => setRefresh((r) => r + 1)}>
              <RefreshCw />
              Refresh
            </button>
            <button onClick={disconnectWallet} disabled={loading}>
              <LogOut />
              Disconnect
            </button>
          </div>
        </details>
      ) : (
        <button className="btn" disabled={loading} onClick={connectWallet}>
          <Wallet />
          {loading ? "Connecting…" : "Connect wallet"}
        </button>
      )}
      {error && (
        <button className="panel menu" onClick={() => setError("")}>
          {error} ×
        </button>
      )}
    </div>
  );
}
