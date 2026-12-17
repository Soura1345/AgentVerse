#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, token, Address, BytesN, Env, String};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Listing {
    pub name: String,
    pub price_stroops: i128,
    pub active: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub owner: Address,
    pub id: u32,
    pub amount: i128,
    pub refund_at: u64,
    pub status: u32, // 0 held, 1 released, 2 refunded
}

// Pin the native asset so callers cannot fund orders with another token.
#[cfg(not(test))]
fn xlm(env: &Env) -> Address {
    Address::from_str(
        env,
        "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    )
}

#[cfg(test)]
fn xlm(env: &Env) -> Address {
    env.storage().instance().get(&0u32).unwrap()
}

#[contract]
pub struct AgentRegistry;

#[contractimpl]
impl AgentRegistry {
    // Each publisher controls their own numeric listing IDs.
    pub fn publish(env: Env, owner: Address, id: u32, listing: Listing) {
        owner.require_auth();
        assert!(
            listing.name.len() > 0 && listing.name.len() <= 64,
            "invalid name"
        );
        assert!(listing.price_stroops > 0, "invalid price");
        env.storage().persistent().set(&(owner, id), &listing);
    }

    pub fn hire(
        env: Env,
        buyer: Address,
        nonce: BytesN<32>,
        owner: Address,
        id: u32,
        amount: i128,
    ) {
        buyer.require_auth();
        let key = (buyer.clone(), nonce);
        let store = env.storage().persistent();
        assert!(!store.has(&key), "duplicate order");
        let listing = Self::get(env.clone(), owner.clone(), id).expect("unknown listing");
        assert!(
            listing.active && listing.price_stroops == amount,
            "listing changed"
        );
        let order = Order {
            owner,
            id,
            amount,
            refund_at: env.ledger().timestamp() + 3600,
            status: 0,
        };
        store.set(&key, &order);
        store.extend_ttl(&key, 100_000, 120_000);
        token::Client::new(&env, &xlm(&env)).transfer(
            &buyer,
            &env.current_contract_address(),
            &amount,
        );
    }

    pub fn order(env: Env, buyer: Address, nonce: BytesN<32>) -> Option<Order> {
        env.storage().persistent().get(&(buyer, nonce))
    }

    pub fn settle(env: Env, buyer: Address, nonce: BytesN<32>, refund: bool) {
        buyer.require_auth();
        let key = (buyer.clone(), nonce);
        let store = env.storage().persistent();
        let mut order: Order = store.get(&key).expect("unknown order");
        assert!(order.status == 0, "already settled");
        let recipient = if refund {
            assert!(env.ledger().timestamp() >= order.refund_at, "too early");
            order.status = 2;
            buyer
        } else {
            order.status = 1;
            order.owner.clone()
        };
        store.set(&key, &order);
        token::Client::new(&env, &xlm(&env)).transfer(
            &env.current_contract_address(),
            &recipient,
            &order.amount,
        );
    }

    pub fn get(env: Env, owner: Address, id: u32) -> Option<Listing> {
        env.storage().persistent().get(&(owner, id))
    }
}

#[cfg(test)]
mod test;
