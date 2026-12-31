import Image from "next/image";
import { useState } from "react";
import type { ISupportedWallet as Provider } from "@stellar-wallets-kit/kit";
import type { Session } from "./auth-client";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { label } from "./network";
import "./sign-in.css";

export type { Provider };

export function Avatar({ session }: { session: Session }) {
  const initial = Array.from(
    session.display_name.trim() || session.account.slice(1),
  )[0];
  return (
    <span className="identityAvatar" aria-hidden="true">
      {session.avatar || initial.toUpperCase()}
    </span>
  );
}

function WalletIcon({ wallet }: { wallet: Provider }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <span className="providerIcon" aria-hidden="true">
      {!loaded && wallet.name.charAt(0).toUpperCase()}
      {wallet.icon && (
        <Image
          unoptimized
          src={wallet.icon}
          alt=""
          width={28}
          height={28}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </span>
  );
}

function WalletList({
  providers,
  discover,
  connectWallet,
}: Pick<Props, "providers" | "discover" | "connectWallet">) {
  if (!providers) return <p role="status">Finding wallets…</p>;
  const available = providers.filter((w) => w.isAvailable);
  const others = providers.filter((w) => !w.isAvailable);
  const install = others.map((w) => (
    <a key={w.id} href={w.url} target="_blank" rel="noopener noreferrer">
      <WalletIcon wallet={w} />
      {w.name}
      <small>Get wallet</small>
      <ArrowUpRight />
    </a>
  ));
  return (
    <>
      <div className="providerList">
        {available.map((w) => (
          <button
            key={w.id}
            aria-label={"Connect " + w.name}
            onClick={() => connectWallet(w)}
          >
            <WalletIcon wallet={w} />
            {w.name}
            <small>Available</small>
            <ArrowRight />
          </button>
        ))}
        {others.length > 0 &&
          (available.length ? (
            <details>
              <summary>More wallets</summary>
              {install}
            </details>
          ) : (
            <>
              <p>No wallet detected. Install a wallet, then refresh.</p>
              {install}
            </>
          ))}
      </div>
      <button className="authQuiet" onClick={discover}>
        <RefreshCw />
        Refresh wallets
      </button>
    </>
  );
}

type Props = {
  identity: Session | null;
  address: string;
  shortAddress: string;
  provider: string;
  providers?: Provider[];
  connecting?: Provider;
  verifying: boolean;
  loading: boolean;
  copied: boolean;
  verify: () => void;
  discover: () => void;
  connectWallet: (wallet: Provider) => void;
  switchWallet: () => void;
  close: () => void;
  copyAddress: () => void;
};

export function SignInView(props: Props) {
  const {
    identity,
    address,
    shortAddress,
    provider,
    connecting,
    verifying,
    loading,
    verify,
    switchWallet,
    close,
    copied,
    copyAddress,
  } = props;
  const step = identity ? 3 : connecting ? 1 : address ? 2 : 0;
  return (
    <div className="authView" key={step}>
      {identity ? (
        <>
          <h2 id="walletTitle" role="status">
            <Check /> Signed in
          </h2>
          <div className="identityCard">
            <small>
              AgentVerse{" "}
              <span>
                <ShieldCheck /> Verified
              </span>
            </small>
            <Avatar session={identity} />
            <strong>{identity.display_name || "Stellar account"}</strong>
            <button
              title={address}
              aria-label="Copy address"
              onClick={copyAddress}
            >
              {copied ? "Copied" : shortAddress}
              <Copy />
            </button>
            <small>
              {label}
              <span>{provider}</span>
            </small>
          </div>
          <button className="btn" onClick={close}>
            Continue <ArrowRight />
          </button>
        </>
      ) : (
        <>
          <div className="authEmblem" aria-hidden="true">
            <span className="mark" />
            {connecting && (
              <>
                <i>•••</i>
                <WalletIcon wallet={connecting} />
              </>
            )}
          </div>
          {connecting ? (
            <>
              <h2 id="walletTitle" role="status">
                Connecting to {connecting.name}
              </h2>
              <p>Approve the connection in your wallet.</p>
            </>
          ) : address ? (
            <>
              <h2 id="walletTitle">Verify your identity</h2>
              <p>
                Sign the request in your wallet to confirm ownership. No fees or
                transfers.
              </p>
              <div className="verifyAccount">
                <strong>{provider || "Connected wallet"}</strong>
                <code>{address}</code>
              </div>
              <button
                className="btn"
                disabled={verifying || loading}
                onClick={verify}
              >
                {verifying ? "Waiting for wallet…" : "Verify wallet"}
                <ArrowRight />
              </button>
              <button
                className="authQuiet"
                disabled={verifying || loading}
                onClick={switchWallet}
              >
                Use another wallet
              </button>
            </>
          ) : (
            <>
              <h2 id="walletTitle">Welcome to AgentVerse</h2>
              <p>Choose a wallet to sign in.</p>
              <WalletList {...props} />
            </>
          )}
          <small className="authNetwork">{label}</small>
        </>
      )}
    </div>
  );
}
