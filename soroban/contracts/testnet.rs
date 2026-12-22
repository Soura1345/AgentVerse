use soroban_sdk::{Address, Env};

// SHA-256 of the exact Stellar Testnet passphrase. This binary cannot fund Mainnet.
const TESTNET: [u8; 32] = [
    206, 224, 48, 45, 89, 132, 77, 50, 189, 202, 145, 92, 130, 3, 221, 68, 179, 63, 187, 126, 220,
    25, 5, 30, 163, 122, 190, 223, 40, 236, 212, 114,
];
pub fn native(env: &Env) -> Address {
    assert!(
        env.ledger().network_id().to_array() == TESTNET,
        "wrong network"
    );
    Address::from_str(
        env,
        "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    )
}

#[cfg(test)]
extern crate std;
#[cfg(test)]
#[test]
fn rejects_other_networks() {
    use soroban_sdk::testutils::Ledger;
    let env = Env::default();
    env.ledger().set_network_id(TESTNET);
    native(&env);
    env.ledger().set_network_id([1; 32]);
    assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| native(&env))).is_err());
}
