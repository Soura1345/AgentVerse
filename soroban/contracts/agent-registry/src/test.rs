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
