"use client";
import { Directory, Catalog } from "../directory";
export default function Marketplace() {
  return (
    <section>
      <small>Agent directory</small>
      <h1>Marketplace</h1>
      <Catalog>{(items) => <Directory agents={items} />}</Catalog>
    </section>
  );
}
