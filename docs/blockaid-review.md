# AgentVerse site review

**Resolved on December 20, 2026.** After the report, Freighter returned `status: hit`, `is_malicious: false` and `malicious_score: 0` for the hostname, origin, homepage and `/#market`. The original scan timestamp stayed the same. The following report is archived for reference.

Open the [Blockaid support portal](https://report.blockaid.io/) and select **Yes, I'm a developer**, **dApp / Website**, and **False Positive**. Use **Freighter** for the wallet and **agentverse-lake.vercel.app** for the domain. Leave the optional associated address blank. Paste the description below, enter the verification code and select **Review & Submit**. If attaching a screenshot, crop out the wallet address.

## Description to paste

Please rescan https://agentverse-lake.vercel.app and review a possible false positive. Freighter displays “This site was flagged as malicious” during a connection request on Stellar Main Net, before any transaction is proposed.

AgentVerse is an AI agent marketplace built for Stellar Testnet. The connect button requests a public wallet address through Stellar Wallets Kit. The app reads balances from Horizon Testnet. Publishing and escrow use separate Testnet signing requests. The app does not ask for a recovery phrase or private key.

On December 20, 2026, Freighter’s scan endpoint returned a December 17 scan with status hit, is_malicious true, is_reachable false and attack type other. It listed no contract reads or writes. The homepage now returns HTTP 200 with the title “AgentVerse | Stellar AI marketplace”. Please review the current deployment and clear the flag if appropriate. If the classification stands, please share the specific behavior or resource that needs remediation.

## Check after review

[Check Freighter’s verdict](https://freighter-backend-prd.stellar.org/api/v1/scan-dapp?url=https%3A%2F%2Fagentverse-lake.vercel.app). Look for a hit with is_malicious set to false. A missing result or failed scan does not confirm clearance. Keep wallet connections on hold if the warning appears again.
