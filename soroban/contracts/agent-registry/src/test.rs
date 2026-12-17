use super::*;
use soroban_sdk::testutils::Address as _;

#[test]
fn publisher_scoped_updates() {
    let env = Env::default();
    let client = AgentRegistryClient::new(&env, &env.register(AgentRegistry, ()));
    let owner = Address::generate(&env);
    let other = Address::generate(&env);
    let mut listing = Listing {
        name: String::from_str(&env, "Document AI"),
        price_stroops: 30_000_000,
        active: true,
    };
    assert!(client.try_publish(&owner, &1, &listing).is_err());
    env.mock_all_auths();
    client.publish(&owner, &1, &listing);
    assert_eq!(client.get(&owner, &1), Some(listing.clone()));
    assert_eq!(client.get(&other, &1), None);
    listing.active = false;
    client.publish(&owner, &1, &listing);
    assert_eq!(client.get(&owner, &1), Some(listing.clone()));
    listing.price_stroops = 0;
    assert!(client.try_publish(&owner, &1, &listing).is_err());
}

#[test]
fn shared_escrow() {
    use soroban_sdk::testutils::Ledger;
    let env = Env::default();
    let contract = env.register(AgentRegistry, ());
    let client = AgentRegistryClient::new(&env, &contract);
    let buyer = Address::generate(&env);
    let owner = Address::generate(&env);
    let asset = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    env.as_contract(&contract, || env.storage().instance().set(&0u32, &asset));
    let token = token::Client::new(&env, &asset);
    env.mock_all_auths();
    token::StellarAssetClient::new(&env, &asset).mint(&buyer, &130);
    for (id, amount) in [(2, 100), (3, 30)] {
        let nonce = BytesN::from_array(&env, &[id as u8; 32]);
        let mut listing = Listing {
            name: String::from_str(&env, "Agent"),
            price_stroops: amount,
            active: false,
        };
        client.publish(&owner, &id, &listing);
        assert!(client
            .try_hire(&buyer, &nonce, &owner, &id, &amount)
            .is_err());
        listing.active = true;
        client.publish(&owner, &id, &listing);
        assert!(client.try_hire(&buyer, &nonce, &owner, &id, &1).is_err());
        client.hire(&buyer, &nonce, &owner, &id, &amount);
        assert!(client
            .try_hire(&buyer, &nonce, &owner, &id, &amount)
            .is_err());
        assert_eq!(token.balance(&contract), amount);
        assert!(client.try_settle(&buyer, &nonce, &true).is_err());
        env.mock_auths(&[]);
        assert!(client.try_settle(&buyer, &nonce, &false).is_err());
        env.mock_all_auths();
        env.ledger().set_timestamp(7200 * id as u64);
        client.settle(&buyer, &nonce, &(id == 2));
        assert!(client.try_settle(&buyer, &nonce, &false).is_err());
    }
    assert_eq!(token.balance(&buyer), 100);
    assert_eq!(token.balance(&owner), 30);
    assert_eq!(token.balance(&contract), 0);
}
