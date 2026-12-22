# Marketplace operations

Run migrations before starting any service. Back up and restore into a disposable database first.
Keep the original registry in REGISTRY_ID and AGENT_PUBLISHER set to its bootstrap publisher.
Bearer-only Testnet access ended with migration 005. The authenticated claim route remains
available for old profiles. Preserve the original browser origin until claims complete.
Simulated orders use separate local bearer storage.

Install the units in infrastructure/systemd on a Linux host with the application in
/opt/agentverse, a dedicated agentverse user and private /etc/agentverse/backend.env.
Enable agentverse-cleanup.timer with systemctl enable --now. On managed infrastructure
schedule backend/cleanup.py every five minutes with the same private database.
Monitor exit codes and alert on missed runs. Grant only the necessary table permissions.
Use TLS and encrypted database and backup storage. Rotate backups within 30 days and
run cleanup immediately after restoring. Never log request bodies, cookies or provider inputs.
Configure the trusted proxy to set the real peer IP. Reject oversized requests at ingress.

## Catalog

Run python resync.py from backend after migrations to seed known listings and
periodically to recheck active publications. The authenticated publisher creates a
draft, previews it, signs publish and requests indexing. Review exact metadata
and version in agent_versions and run python resync.py --approve PUBLISHER ID REVISION.
APPROVED_CREATORS can list comma-separated trusted Testnet publishers for automatic
approval. Other publishers remain pending. Deactivate by clearing Active and publishing.
Only the built-in csv and pdf execution templates are supported. Unlisted metadata
does not hide public on-chain fields.

## Workers

Run backend/worker.py under a supervisor alongside the API with the same database,
registry and model configuration. Enable agentverse-worker.service on the worker
host. SQLite demos run a polling thread automatically. Jobs are leased for five
minutes with at most three claims per attempt. A retry creates another attempt
on the same funded order. Monitor queue age, expired leases and model budgets.
Only approved built-in handlers execute. External adapters are disabled.
