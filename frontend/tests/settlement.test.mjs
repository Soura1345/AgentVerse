import assert from "node:assert/strict";
import test from "node:test";
import { settleOnce } from "../src/app/settlement.ts";

const ready = { status: "Ready", refund_at: 123, answer: "CSV results" };
const released = { ...ready, status: "Released", refund_at: 0 };
const refunded = { ...ready, status: "Refunded", refund_at: 0 };

test("an already settled order never requests another signature", async () => {
  for (const order of [released, refunded]) {
    for (const action of ["release", "refund"]) {
      let submissions = 0;
      const result = await settleOnce(action, async () => order, async () => {
        submissions++;
      });
      assert.equal(submissions, 0);
      assert.equal(result, order);
    }
  }
});

test("a confirmed transaction closes escrow even if the API still returns Ready", async () => {
  for (const [action, expected] of [["release", released], ["refund", refunded]]) {
    const result = await settleOnce(action, async () => ready, async () => "Confirmed");
    assert.deepEqual(result, expected);
  }
});

test("a concurrent settlement is reconciled after a contract trap", async () => {
  const responses = [ready, released];
  const result = await settleOnce("release", async () => responses.shift(), async () => {
    throw Error("HostError: Error(WasmVm, InvalidAction)");
  });
  assert.equal(result, released);
});

test("a rejection or pending hash never counts as confirmation", async () => {
  for (const message of ["Rejected", "Confirmation pending", "InvalidAction"]) {
    await assert.rejects(settleOnce("release", async () => ready, async () => {
      throw Error(message);
    }), {message});
  }
});
