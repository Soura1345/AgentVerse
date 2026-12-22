# Template release checklist

1. Register a fixed handler and version in catalog, parser and worker. Require a synthetic creator preview, check the quoted fixed listing price and disclose the network fee separately.
2. Use UTF-8 .txt up to 64 KiB and the listing line cap. Return version 1 with text and up to 50 lines. All three handlers have a 12 second process timeout, 8 CPU seconds and zero metered model cost. Clear successful input immediately, other uploads after 24 hours, filenames after seven days and reports after 30 days.
3. Run test_templates.py for expected answers, contact rejection, private text and destination checks. Resume AI compares keywords before and after a line containing ---JOB--- and cites missing terms by job line. Redact manually. Code Review AI flags TODOs, debug prints and bare exceptions in source.txt and never runs source. Research AI accepts a query up to 240 characters, retrieves only RFC 8259 and 4180 and ranks excerpts by shared terms locally. Limit worker HTTPS egress to the RFC Editor for this template. See the synthetic inputs in backend/test_templates.py.
4. With disposable avcreator1 and avbuyer aliases, run python testnet_templates.py ISOLATED_REGISTRY. Require successful publish, forced failure, retry, known answer and verified native settlement on each. Keep public discovery off during this test.
5. Record receipts and set RELEASED_TEMPLATES=resume,code,research only for passing handlers. Individual revisions still require approval. Remove a template from this list to stop new hires without blocking paid work.

## Isolated Testnet run

Registry CBH45RP3B5JFYHXI42VYU24C7QGPWHRYAUF5QZDWY3OBBT2V62GYYV5A, listings 4–6.
Each recovered from a synthetic timeout on the same funded order and released 10,000 stroops.
- [resume](https://stellar.expert/explorer/testnet/tx/ecdf3a79f15a5c2f8c018d4105cff58d33712ffe1a7ff2627e4b82a1a5b56412)
- [code](https://stellar.expert/explorer/testnet/tx/5e1707eeeda738dd865d5d1ed390cce01703459e0cd3ed27123bc49299914c21)
- [research](https://stellar.expert/explorer/testnet/tx/dbc4d0cc74ad169b59f5c252ae0fb2a0b1362d241b0d931bdbe5dfa9942e4f55)
