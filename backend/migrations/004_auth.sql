CREATE TABLE auth_challenges (
    tx_hash TEXT PRIMARY KEY,
    account TEXT NOT NULL,
    expires_at BIGINT NOT NULL
);
CREATE INDEX auth_challenge_expiry ON auth_challenges (expires_at);

CREATE TABLE wallet_profiles (
    network TEXT NOT NULL,
    account TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (network, account)
);

CREATE TABLE auth_sessions (
    token_hash TEXT PRIMARY KEY,
    network TEXT NOT NULL,
    account TEXT NOT NULL,
    origin TEXT NOT NULL,
    csrf TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    FOREIGN KEY (network, account) REFERENCES wallet_profiles (network, account)
);
CREATE INDEX auth_session_expiry ON auth_sessions (expires_at);
