"use client";

import { useState, useEffect } from "react";

import {
  Bot,
  Wallet,
  Copy,
  Check,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  ArrowRight,
} from "lucide-react";

let kitPromise: Promise<
  typeof import("@stellar-wallets-kit/kit")
> | undefined;

// Initialize Stellar Wallets Kit
async function initializeWalletKit() {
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
            primary: "#8b5cf6",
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

export default function Home() {
  const [address, setAddress] = useState("");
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

      const { StellarWalletsKit } =
        await initializeWalletKit();

      const result = await StellarWalletsKit.authModal();

      if (result.address) {
        setAddress(result.address);
      }
    } catch (err) {
      console.error("Wallet connection error:", err);

      setError(
        "Wallet connection failed or was cancelled."
      );
    } finally {
      setLoading(false);
    }
  }

  // Disconnect Wallet
  async function disconnectWallet() {
    try {
      setLoading(true);

      const { StellarWalletsKit } =
        await initializeWalletKit();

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
        const { StellarWalletsKit, KitEventType } =
          await initializeWalletKit();

        if (!active) return;

        unsubscribe = StellarWalletsKit.on(
          KitEventType.STATE_UPDATED,
          (event) => {
            if (active) {
              setAddress(event.payload.address ?? "");
            }
          }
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
  }, []);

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
          }
        );

        if (response.status === 404) {
          setBalanceError(
            "Account is not funded on Stellar Testnet."
          );
          return;
        }

        if (!response.ok) {
          throw new Error("Balance request failed");
        }

        const data = await response.json();

        const nativeBalance = data.balances.find(
          (asset: { asset_type: string; balance: string }) =>
            asset.asset_type === "native"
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
    <main className="min-h-screen bg-[#070B14] text-white">

      {/* NAVBAR */}

      <nav className="flex flex-wrap items-center
        justify-between gap-4 border-b border-slate-800
        px-6 py-5 md:px-12">

        {/* Logo */}

        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-violet-600 p-2">
            <Bot size={28} />
          </div>

          <h1 className="text-2xl font-bold">
            Agent<span className="text-violet-400">
              Verse
            </span>
          </h1>
        </div>

        {/* Navigation */}

        <div className="hidden items-center gap-8
          text-sm text-slate-400 md:flex">

          <a href="#" className="hover:text-white">
            Home
          </a>

          <a href="#marketplace" className="hover:text-white">
            Marketplace
          </a>

          <a href="#wallet" className="hover:text-white">
            Wallet
          </a>
        </div>

        <div className="flex items-center gap-3">

          {/* Network */}

          <div className="hidden items-center gap-2
            rounded-full border border-green-500/30
            bg-green-500/10 px-4 py-2 sm:flex">

            <span className="h-2 w-2 rounded-full
              bg-green-400" />

            <span className="text-sm text-green-400">
              Testnet
            </span>
          </div>

          {/* CONNECT WALLET BUTTON */}

          <button
            type="button"
            onClick={address ? disconnectWallet : connectWallet}
            disabled={loading}
            className={`flex cursor-pointer items-center
              gap-2 rounded-xl px-5 py-3 font-semibold
              transition-all duration-300
              disabled:opacity-50
              ${
                address
                  ? "bg-red-600 hover:bg-red-700"
                  : "bg-violet-600 hover:bg-violet-700"
              }`}
          >
            {address ? (
              <LogOut size={18} />
            ) : (
              <Wallet size={18} />
            )}

            {loading
              ? "Please wait..."
              : address
                ? "Disconnect"
                : "Connect Wallet"}
          </button>
        </div>
      </nav>

      {/* HERO SECTION */}

      <section className="mx-auto max-w-5xl px-6
        py-24 text-center">

        <div className="mb-7 inline-flex items-center
          gap-2 rounded-full border border-violet-500/30
          bg-violet-500/10 px-5 py-2">

          <Sparkles
            size={16}
            className="text-violet-400"
          />

          <span className="text-sm text-violet-300">
            Powered by Stellar Blockchain
          </span>
        </div>

        <h2 className="text-4xl font-bold leading-tight
          md:text-6xl">

          Discover and Hire

          <span className="mt-2 block bg-gradient-to-r
            from-violet-400 to-cyan-400 bg-clip-text
            text-transparent">

            Autonomous AI Agents

          </span>
        </h2>

        <p className="mx-auto mt-6 max-w-2xl
          text-lg leading-8 text-slate-400">

          Create, publish, hire and monetize intelligent
          AI agents using decentralized payments and
          Stellar smart contracts.

        </p>

        {/* Hero buttons */}

        <div className="mt-10 flex flex-wrap
          justify-center gap-4">

          <a
            href="#marketplace"
            className="flex items-center gap-2
              rounded-xl bg-violet-600 px-6 py-3
              font-semibold hover:bg-violet-700"
          >
            Explore Marketplace
            <ArrowRight size={18} />
          </a>

          {!address && (
            <button
              onClick={connectWallet}
              disabled={loading}
              className="flex cursor-pointer items-center
                gap-2 rounded-xl border border-slate-700
                px-6 py-3 font-semibold
                hover:bg-slate-800"
            >
              <Wallet size={18} />

              {loading ? "Connecting..." : "Connect Wallet"}
            </button>
          )}
        </div>

        {/* ERROR MESSAGE */}

        {error && (
          <div
            role="alert"
            className="mx-auto mt-6 max-w-lg rounded-xl
              border border-red-500/30 bg-red-500/10
              p-4 text-red-400"
          >
            {error}
          </div>
        )}

        {/* WALLET DASHBOARD */}

        <div id="wallet">
          {address && (
            <div className="mx-auto mt-14 max-w-2xl
              rounded-3xl border border-slate-800
              bg-slate-900 p-6 text-left">

              <div className="mb-6 flex items-center
                justify-between">

                <h3 className="flex items-center
                  gap-2 text-xl font-semibold">

                  <Wallet className="text-violet-400" />
                  Wallet Dashboard

                </h3>

                <span className="text-sm text-green-400">
                  ● Connected
                </span>
              </div>

              {/* Public Address */}

              <p className="mb-2 text-sm text-slate-400">
                Public Wallet Address
              </p>

              <div className="flex items-center
                justify-between gap-3 rounded-xl
                bg-slate-950 p-4">

                <p className="break-all font-mono
                  text-sm text-slate-300">
                  {address}
                </p>

                <button
                  onClick={copyAddress}
                  aria-label="Copy wallet address"
                  className="shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <Check className="text-green-400" />
                  ) : (
                    <Copy className="text-slate-400" />
                  )}
                </button>
              </div>

              {copied && (
                <p className="mt-2 text-sm text-green-400">
                  Address copied!
                </p>
              )}

              {/* Balance and network */}

              <div className="mt-6 grid gap-4
                sm:grid-cols-2">

                <div className="rounded-2xl
                  bg-slate-950 p-5">

                  <div className="flex items-center
                    justify-between">

                    <p className="text-slate-400">
                      XLM Balance
                    </p>

                    <button
                      onClick={() => setRefresh((n) => n + 1)}
                      disabled={balanceLoading}
                      aria-label="Refresh balance"
                      className="cursor-pointer"
                    >
                      <RefreshCw
                        size={18}
                        className={
                          balanceLoading
                            ? "animate-spin text-violet-400"
                            : "text-slate-400"
                        }
                      />
                    </button>
                  </div>

                  <h3 className="mt-4 text-2xl
                    font-bold text-violet-400">

                    {balanceLoading
                      ? "Loading..."
                      : balance
                        ? `${balance} XLM`
                        : "Unavailable"}

                  </h3>
                </div>

                <div className="rounded-2xl
                  bg-slate-950 p-5">

                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      size={18}
                      className="text-green-400"
                    />

                    <p className="text-slate-400">
                      Application Network
                    </p>
                  </div>

                  <h3 className="mt-4 text-2xl
                    font-bold text-green-400">
                    Stellar Testnet
                  </h3>
                </div>
              </div>

              {balanceError && (
                <div className="mt-5 rounded-xl
                  bg-amber-500/10 p-4">

                  <p className="text-sm text-amber-400">
                    {balanceError}
                  </p>

                  <a
                    href="https://lab.stellar.org/account/fund"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block
                      text-sm text-violet-400 underline"
                  >
                    Fund through Stellar Lab
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* MARKETPLACE PREVIEW */}

      <section
        id="marketplace"
        className="mx-auto max-w-6xl px-6 pb-24"
      >
        <h2 className="mb-8 text-center
          text-3xl font-bold">

          Featured AI Agents

        </h2>

        <div className="grid gap-6 md:grid-cols-3">

          {[
            {
              name: "Research AI",
              description:
                "Research topics and generate structured reports.",
              price: "5 XLM",
            },
            {
              name: "DataMind AI",
              description:
                "Analyze datasets and generate visualizations.",
              price: "10 XLM",
            },
            {
              name: "Document AI",
              description:
                "Summarize PDFs and extract useful insights.",
              price: "3 XLM",
            },
          ].map((agent) => (
            <div
              key={agent.name}
              className="rounded-2xl border
                border-slate-800 bg-slate-900 p-6
                transition hover:border-violet-500"
            >
              <Bot
                size={36}
                className="mb-4 text-violet-400"
              />

              <h3 className="text-xl font-semibold">
                {agent.name}
              </h3>

              <p className="mt-3 text-slate-400">
                {agent.description}
              </p>

              <div className="mt-6 flex items-center
                justify-between">

                <span className="font-bold text-violet-400">
                  {agent.price}
                </span>

                <span className="rounded-full
                  bg-slate-800 px-3 py-1
                  text-xs text-slate-400">
                  Coming Soon
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FOOTER */}

      <footer className="border-t border-slate-800
        p-6 text-center text-sm text-slate-500">

        © 2026 AgentVerse · Built on Stellar

      </footer>
    </main>
  );
}