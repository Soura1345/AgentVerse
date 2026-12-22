#![no_std]
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env,
    IntoVal, String,
};

const DAY: u64 = 86400;
const HELD: u32 = 0;
const RELEASED: u32 = 1;
const REFUNDED: u32 = 2;
const DELIVERED: u32 = 3;
const DISPUTED: u32 = 4;

#[contracttype]
#[derive(Clone)]
pub struct Listing {
    pub name: String,
    pub active: bool,
    pub price_stroops: i128,
}

#[contracttype]
#[derive(Clone)]
struct Roles {
    registry: Address,
    delivery: Address,
    resolver: Address,
}

#[contracttype]
#[derive(Clone)]
pub struct Purchase {
    pub buyer: Address,
    pub owner: Address,
    pub nonce: BytesN<32>,
    pub id: u32,
    pub asset: Address,
    pub amount: i128,
    pub fee: i128,
    pub version: u32,
    pub status: u32,
    pub deadline: u64,
}

#[contractevent(topics=["escrow_v2"])]
pub struct Transition {
    #[topic]
    pub buyer: Address,
    #[topic]
    pub nonce: BytesN<32>,
    pub status: u32,
    pub deadline: u64,
}

#[contract]
pub struct Escrow;

fn roles(env: &Env) -> Roles {
    env.storage().instance().get(&0u32).unwrap()
}

fn save(env: &Env, p: &Purchase) {
    let key = (p.buyer.clone(), p.nonce.clone());
    let store = env.storage().persistent();
    store.set(&key, p);
    store.extend_ttl(&key, 220000, 300000);
    env.storage().instance().extend_ttl(220000, 300000);
    Transition {
        buyer: p.buyer.clone(),
        nonce: p.nonce.clone(),
        status: p.status,
        deadline: p.deadline,
    }
    .publish(env);
}

fn get(env: &Env, buyer: Address, nonce: BytesN<32>) -> Purchase {
    env.storage()
        .persistent()
        .get(&(buyer, nonce))
        .expect("missing order")
}

fn pay(env: &Env, mut p: Purchase, refund: bool) {
    assert!(matches!(p.status, HELD | DELIVERED | DISPUTED), "closed");
    p.status = if refund { REFUNDED } else { RELEASED };
    save(env, &p);
    let recipient = if refund { &p.buyer } else { &p.owner };
    token::Client::new(env, &p.asset).transfer(
        &env.current_contract_address(),
        recipient,
        &p.amount,
    );
}

#[contractimpl]
impl Escrow {
    pub fn __constructor(env: Env, registry: Address, delivery: Address, resolver: Address) {
        assert!(
            delivery != resolver && delivery != registry && resolver != registry,
            "separate authorities"
        );
        env.storage().instance().set(
            &0u32,
            &Roles {
                registry,
                delivery,
                resolver,
            },
        );
    }
    pub fn order(env: Env, buyer: Address, nonce: BytesN<32>) -> Option<Purchase> {
        env.storage().persistent().get(&(buyer, nonce))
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
        let r = roles(&env);
        for party in [&buyer, &owner] {
            assert!(
                *party != r.delivery && *party != r.resolver,
                "conflicting authority"
            );
        }
        assert!(
            !env.storage()
                .persistent()
                .has(&(buyer.clone(), nonce.clone())),
            "duplicate order"
        );
        let listing: Option<Listing> = env.invoke_contract(
            &r.registry,
            &symbol_short!("get"),
            (owner.clone(), id).into_val(&env),
        );
        let l = listing.expect("unknown listing");
        assert!(
            l.active && amount > 0 && l.price_stroops == amount,
            "stale quote"
        );
        #[cfg(not(test))]
        let asset = Address::from_str(
            &env,
            "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        );
        #[cfg(test)]
        let asset: Address = env.storage().instance().get(&1u32).unwrap();
        let p = Purchase {
            buyer,
            nonce,
            owner,
            id,
            amount,
            asset,
            version: 2,
            fee: 0,
            status: HELD,
            deadline: env.ledger().timestamp() + DAY,
        };
        save(&env, &p);
        token::Client::new(&env, &p.asset).transfer(
            &p.buyer,
            &env.current_contract_address(),
            &amount,
        );
    }
    pub fn deliver(env: Env, buyer: Address, nonce: BytesN<32>) {
        roles(&env).delivery.require_auth();
        let mut p = get(&env, buyer, nonce);
        let now = env.ledger().timestamp();
        assert!(p.status == HELD && now < p.deadline, "delivery closed");
        p.status = DELIVERED;
        p.deadline = now + 2 * DAY;
        save(&env, &p);
    }
    pub fn accept(env: Env, buyer: Address, nonce: BytesN<32>) {
        buyer.require_auth();
        let p = get(&env, buyer, nonce);
        assert!(p.status == DELIVERED, "no delivery");
        pay(&env, p, false);
    }
    pub fn dispute(env: Env, buyer: Address, nonce: BytesN<32>) {
        buyer.require_auth();
        let mut p = get(&env, buyer, nonce);
        let now = env.ledger().timestamp();
        assert!(p.status == DELIVERED && now < p.deadline, "review closed");
        p.status = DISPUTED;
        p.deadline = now + 7 * DAY;
        save(&env, &p);
    }
    pub fn resolve(env: Env, buyer: Address, nonce: BytesN<32>, refund: bool) {
        roles(&env).resolver.require_auth();
        let p = get(&env, buyer, nonce);
        assert!(
            p.status == DISPUTED && env.ledger().timestamp() < p.deadline,
            "resolution closed"
        );
        pay(&env, p, refund);
    }
    // At the boundary anyone can trigger the predetermined payout. No recipient parameter.
    pub fn finalize(env: Env, buyer: Address, nonce: BytesN<32>) {
        let p = get(&env, buyer, nonce);
        assert!(env.ledger().timestamp() >= p.deadline, "too early");
        let refund = p.status != DELIVERED;
        pay(&env, p, refund);
    }
}

#[cfg(test)]
mod test;
