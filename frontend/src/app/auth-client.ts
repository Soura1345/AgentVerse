type Kit = typeof import("@stellar-wallets-kit/kit").StellarWalletsKit;

export type Session = {
  account: string;
  csrf: string;
  network: "testnet";
  expires_at: number;
  display_name: string;
  avatar: string;
};

async function request(path: string, body?: object, csrf?: string) {
  const response = await fetch("/api/auth/" + path, {
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    ...(body && {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(csrf ? { "X-CSRF-Token": csrf } : { "X-AV-Signin": "1" }),
      },
      body: JSON.stringify(body),
    }),
  });
  if (response.status === 401 && (path === "session" || path === "logout")) return null;
  const data = await response.json();
  if (!response.ok) throw Error(typeof data.detail === "string" ? data.detail : "Sign-in failed.");
  return data;
}

export function currentSession(): Promise<Session | null> {
  return request("session");
}

export async function logout(session: Session) {
  await request("logout", {}, session.csrf);
}

export function saveProfile(session: Session, display_name: string, avatar: string): Promise<Session> {
  return request("profile", { display_name, avatar }, session.csrf);
}

export async function validateChallenge(
  challenge: { transaction: string; network_passphrase: string },
  account: string,
  signer: string,
  home: string,
  web: string,
) {
  const { WebAuth, Networks } = await import("@stellar/stellar-sdk");
  const { tx, clientAccountID, memo } = WebAuth.readChallengeTx(
    challenge.transaction, signer, Networks.TESTNET, home, web,
  );
  const now = Date.now() / 1000;
  const start = Number(tx.timeBounds?.minTime);
  const end = Number(tx.timeBounds?.maxTime);
  const domain = tx.operations[1];
  if (
    challenge.network_passphrase !== Networks.TESTNET ||
    clientAccountID !== account || memo !== null ||
    !(start <= now && now < end && end - start <= 180) ||
    tx.operations.length !== 2 || domain.type !== "manageData" ||
    domain.name !== "web_auth_domain" || domain.source !== signer
  ) throw Error("Unexpected wallet, network, domain or expiry. Sign-in stopped.");
  return tx;
}

export async function assertWallet(kit: Kit, account: string) {
  const { Networks } = await import("@stellar/stellar-sdk");
  const state = kit.instance.getSnapshot();
  if (state.activeAddress !== account || state.selectedNetwork !== Networks.TESTNET)
    throw Error("Wallet changed. Reconnect on Stellar Testnet.");
  // Signing in requires a live network check. Payment adapters remain independent.
  const network = await kit.getNetwork().catch(() => {
    throw Error("Use a wallet that can report its current Stellar network.");
  });
  if (network.networkPassphrase !== Networks.TESTNET)
    throw Error("Switch your wallet to Stellar Testnet.");
  if (kit.selectedModule.productId === "varial") {
    const { address } = await kit.selectedModule.getAddress({ skipRequestAccess: true });
    if (address !== account) throw Error("Your wallet account changed. Reconnect.");
  }
}

export async function signIn(kit: Kit, account: string): Promise<Session> {
  if (location.protocol !== "https:") throw Error("Wallet sign-in requires HTTPS.");
  const { Networks, StellarToml, StrKey, Transaction } = await import("@stellar/stellar-sdk");
  if (!StrKey.isValidEd25519PublicKey(account))
    throw Error("Sign in with a classic Stellar G account.");
  await assertWallet(kit, account);
  const home = process.env.NEXT_PUBLIC_SEP10_HOME_DOMAIN || location.host;
  const metadata = await StellarToml.Resolver.resolve(home, { timeout: 5000 });
  if (!metadata.SIGNING_KEY || metadata.NETWORK_PASSPHRASE !== Networks.TESTNET ||
      metadata.WEB_AUTH_ENDPOINT !== location.origin + "/api/auth/challenge")
    throw Error("The published wallet sign-in settings do not match this site.");
  const params = new URLSearchParams({ account, home_domain: home });
  const challenge = await request("challenge?" + params);
  const original = await validateChallenge(challenge, account, metadata.SIGNING_KEY, home, location.host);
  await assertWallet(kit, account);
  const { signedTxXdr } = await kit.signTransaction(challenge.transaction, {
    address: account, networkPassphrase: Networks.TESTNET,
  });
  const signed = new Transaction(signedTxXdr, Networks.TESTNET);
  const signedHash = signed.hash();
  if (!original.hash().every((byte, i) => byte === signedHash[i]))
    throw Error("The wallet returned a different sign-in request.");
  await assertWallet(kit, account);
  const session: Session = await request("verify", { transaction: signedTxXdr });
  try {
    await assertWallet(kit, session.account);
    if (session.account !== account || session.network !== "testnet") throw Error("Wallet changed.");
  } catch (error) {
    await logout(session);
    throw error;
  }
  return session;
}
