#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, String};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Listing {
    pub name: String,
    pub price_stroops: i128,
    pub active: bool,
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

    pub fn get(env: Env, owner: Address, id: u32) -> Option<Listing> {
        env.storage().persistent().get(&(owner, id))
    }
}

#[cfg(test)]
mod test;
