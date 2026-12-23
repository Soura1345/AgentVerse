use super::*;
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke};

#[contract]
struct Catalog;
#[contractimpl]
impl Catalog {
    pub fn get(env: Env, owner: Address, id: u32) -> Option<Listing> {
        let _ = owner;
        Some(Listing {
            name: String::from_str(&env, "test"),
            active: id == 2,
            price_stroops: 100,
        })
    }
}

#[test]
fn transitions_and_payouts() {
    let env = Env::default();
    let registry = env.register(Catalog, ());
    let delivery = Address::generate(&env);
    let resolver = Address::generate(&env);
    let buyer = Address::generate(&env);
    let owner = Address::generate(&env);
    let contract = env.register(Escrow, (&registry, &delivery, &resolver));
    let c = EscrowClient::new(&env, &contract);
    let asset = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    env.as_contract(&contract, || env.storage().instance().set(&1u32, &asset));
    let token = token::Client::new(&env, &asset);
    env.mock_all_auths();
    token::StellarAssetClient::new(&env, &asset).mint(&buyer, &600);
    for i in 0..6 {
        let nonce = BytesN::from_array(&env, &[i; 32]);
        let start = env.ledger().timestamp();
        env.mock_auths(&[]);
        assert!(c.try_hire(&buyer, &nonce, &owner, &2, &100).is_err());
        env.mock_all_auths();
        assert!(c.try_hire(&buyer, &nonce, &owner, &2, &99).is_err());
        assert!(c.try_hire(&buyer, &nonce, &owner, &3, &100).is_err());
        c.hire(&buyer, &nonce, &owner, &2, &100);
        assert!(c.try_hire(&buyer, &nonce, &owner, &2, &100).is_err());
        assert!(c.try_accept(&buyer, &nonce).is_err());
        assert!(c.try_finalize(&buyer, &nonce).is_err());
        if i == 0 {
            env.ledger().set_timestamp(start + DAY);
            assert!(c.try_deliver(&buyer, &nonce).is_err());
            c.finalize(&buyer, &nonce);
        } else {
            let args = (buyer.clone(), nonce.clone()).into_val(&env);
            let invoke = MockAuthInvoke {
                contract: &contract,
                fn_name: "deliver",
                args,
                sub_invokes: &[],
            };
            assert!(c
                .mock_auths(&[MockAuth {
                    address: &buyer,
                    invoke: &invoke
                }])
                .try_deliver(&buyer, &nonce)
                .is_err());
            c.mock_auths(&[MockAuth {
                address: &delivery,
                invoke: &invoke,
            }])
            .deliver(&buyer, &nonce);
            env.mock_auths(&[]);
            assert!(c.try_accept(&buyer, &nonce).is_err());
            assert!(c.try_dispute(&buyer, &nonce).is_err());
            env.mock_all_auths();
            assert!(c.try_finalize(&buyer, &nonce).is_err());
            if i == 1 {
                c.accept(&buyer, &nonce);
            } else if i == 2 {
                env.ledger().set_timestamp(start + 2 * DAY);
                assert!(c.try_dispute(&buyer, &nonce).is_err());
                c.finalize(&buyer, &nonce);
            } else {
                c.dispute(&buyer, &nonce);
                assert!(c.try_accept(&buyer, &nonce).is_err());
                let invoke = MockAuthInvoke {
                    contract: &contract,
                    fn_name: "resolve",
                    args: (buyer.clone(), nonce.clone(), true).into_val(&env),
                    sub_invokes: &[],
                };
                assert!(c
                    .mock_auths(&[MockAuth {
                        address: &owner,
                        invoke: &invoke
                    }])
                    .try_resolve(&buyer, &nonce, &true)
                    .is_err());
                env.mock_all_auths();
                if i == 5 {
                    env.ledger().set_timestamp(start + 7 * DAY);
                    assert!(c.try_resolve(&buyer, &nonce, &false).is_err());
                    c.finalize(&buyer, &nonce);
                } else {
                    c.resolve(&buyer, &nonce, &(i == 3));
                }
            }
        }
        assert!(c.try_accept(&buyer, &nonce).is_err());
        assert!(c.try_resolve(&buyer, &nonce, &true).is_err());
        assert!(c.try_finalize(&buyer, &nonce).is_err());
        assert_eq!(token.balance(&contract), 0);
        assert_eq!(token.balance(&buyer) + token.balance(&owner), 600);
    }
    assert_eq!(token.balance(&buyer), 300);
    assert_eq!(token.balance(&owner), 300);
}
