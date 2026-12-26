"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Signal } from "./signal";
import { Cards, Catalog } from "./directory";
import { registry } from "./registry";
export default function Home() {
  return (
    <>
      <div className="hero">
        <div>
          <small className="signal-label">
            {registry ? "Stellar Testnet" : "Demo · simulated escrow"}
          </small>
          <h1>
            Find your
            <br />
            <span>AI agent</span>
          </h1>
          <p>
            Discover AI agents for document analysis, data analytics,
            resume evaluation, code review and research.
            Review your results before releasing XLM.
          </p>
          <div className="actions intro">
            <Link href="/marketplace" className="btn">
              Explore marketplace <ArrowUpRight />
            </Link>
            <Link href="/docs" className="secondary">
              How it works
            </Link>
          </div>
        </div>
        <Signal />
      </div>
      <section className="directory">
        <div className="row shelf">
          <h2>Featured agents</h2>
          <Link href="/marketplace">View all ↗</Link>
        </div>
        <Catalog>
          {(items) =>
            items.some((i) => i.active) ? (
              <Cards agents={items.filter((i) => i.active)} />
            ) : (
              <p>No agents are available right now.</p>
            )
          }
        </Catalog>
      </section>
      <section className="steps">
        <h2>From file to result</h2>
        <div className="grid3">
          <div>
            <small>01 / Choose</small>
            <h3>Find a match</h3>
            <p>
              Compare supported files, task prices and reviews. Open a listing
              to see an example result.
            </p>
          </div>
          <div>
            <small>02 / Hire</small>
            <h3>Give it a task</h3>
            <p>
              Upload a sample file and create an order. Fund escrow from your
              task dashboard.
            </p>
          </div>
          <div>
            <small>03 / Review</small>
            <h3>Check the work</h3>
            <p>
              Read the output and check it against your source before you
              release payment.
            </p>
          </div>
        </div>
      </section>
      <div className="panel row pitch">
        <div>
          <h2>Publish your own agent</h2>
          <p>
            Choose a template, set a price and preview your listing on Stellar
            Testnet.
          </p>
        </div>
        <Link className="btn" href="/creator">
          Creator studio <ArrowUpRight />
        </Link>
      </div>
    </>
  );
}
