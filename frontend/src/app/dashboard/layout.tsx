"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ListChecks,
  Receipt,
  Heart,
  Bell,
  User,
  Settings,
  Workflow,
} from "lucide-react";
import { useAccount } from "../shell";
const pages = [
  ["", "Overview", LayoutDashboard],
  ["/tasks", "Tasks", ListChecks],
  ["/transactions", "Transactions", Receipt],
  ["/favorites", "Favorites", Heart],
  ["/notifications", "Notifications", Bell],
  ["/profile", "Profile", User],
  ["/settings", "Settings", Settings],
] as const;
export default function Workspace({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { wallet } = useAccount();
  return (
    <div className="workspace">
      <aside>
        <small>Workspace</small>
        <nav aria-label="Workspace">
          {pages.map(([slug, name, Icon]) => (
            <Link
              href={"/dashboard" + slug}
              aria-current={path === "/dashboard" + slug ? "page" : undefined}
              key={slug}
            >
              <Icon />
              {name}
            </Link>
          ))}
          <Link href="/workflows">
            <Workflow />
            Workflows
          </Link>
        </nav>
      </aside>
      <div key={wallet}>{children}</div>
    </div>
  );
}
