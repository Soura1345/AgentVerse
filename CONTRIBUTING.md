# Contributing to AgentVerse

## Setup
Use Node.js 24 or 26 and Python 3.13 or 3.14.
Follow the [Quick start](README.md#quick-start).

## Tests
Backend:
```sh
cd backend
.venv/bin/python test_document.py
.venv/bin/python test_orders.py
```
Frontend:
```sh
cd frontend
npm ci
npm run lint
node --test tests/*.test.mjs
npm run build
```
Contracts:
```sh
cd soroban
cargo test -p agent-registry
cargo test -p escrow-v2
```

## Pull requests
1. Comment on an issue and wait to be assigned.
2. Fork the repo and create a branch.
3. Keep the change focused and add tests where needed.
4. Open a pull request with `Closes #<issue number>`.

Never commit secret keys or `.env` files.
