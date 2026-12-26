"use client";
import { Dashboard } from "../../tasks";
import { useAccount } from "../../shell";
export default function Tasks() {
  return <Dashboard wallet={useAccount().wallet} />;
}
