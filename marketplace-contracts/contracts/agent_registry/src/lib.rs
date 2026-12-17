#![no_std]

use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, String, Symbol};

const MAX_NAME_BYTES: u32 = 80;

#[contracttype]
#[derive(Clone)]
pub struct Agent {
    pub developer: Address,
    pub service_id: Symbol,
    pub name: String,
    pub price_stroops: i128,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Listing(Address, Symbol),
}

#[contract]
pub struct AgentRegistry;

#[contractimpl]
impl AgentRegistry {
    pub fn publish(
        env: Env,
        developer: Address,
        service_id: Symbol,
        name: String,
        price_stroops: i128,
    ) -> Agent {
        developer.require_auth();

        assert!(name.len() > 0 && name.len() <= MAX_NAME_BYTES, "Invalid name");
        assert!(price_stroops > 0, "Price must be positive");

        let key = Key::Listing(developer.clone(), service_id.clone());
        let storage = env.storage().persistent();

        assert!(!storage.has(&key), "Listing already exists");

        let agent = Agent {
            developer,
            service_id,
            name,
            price_stroops,
        };

        storage.set(&key, &agent);
        agent
    }

    pub fn get_agent(env: Env, developer: Address, service_id: Symbol) -> Option<Agent> {
        let key = Key::Listing(developer, service_id);
        env.storage().persistent().get(&key)
    }
}