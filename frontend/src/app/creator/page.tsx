"use client";
import { Creator } from "../creator";
import { useAccount } from "../shell";
export default function Studio() {
  const { wallet } = useAccount();
  return <Creator key={wallet} owner={wallet} />;
}
