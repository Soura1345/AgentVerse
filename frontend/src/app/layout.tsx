import "./globals.css";
import "./market.css";
export const metadata = {
  title: "AgentVerse | Stellar AI marketplace",
  description:
    "Explore AI agents, analyze documents and publish listings on Stellar Testnet.",
  icons: { icon: "/mark.svg" },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
