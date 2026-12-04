"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Columns2,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Search,
  Settings,
  UserCircle2,
} from "lucide-react";
import { Logo } from "./logo";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/auth/auth-provider";

export const nav = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/documents", label: "My Documents", icon: FileText },
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/compare", label: "Compare", icon: Columns2 },
  { href: "/search", label: "Search", icon: Search },
  { href: "/history", label: "History", icon: History },
  { href: "/settings", label: "Settings", icon: Settings },
];

export const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  return (
    <aside className="glass sticky top-0 hidden h-screen print:hidden w-64 shrink-0 flex-col border-y-0 border-l-0 px-4 py-6 lg:flex">
      <Link href="/" className="px-2">
        <Logo />
      </Link>

      <nav className="mt-8 flex flex-1 flex-col gap-1">
        {nav.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-white/5 hover:text-foreground",
                active && "bg-primary text-white shadow-lg shadow-primary/30 hover:bg-primary hover:text-white"
              )}
            >
              <Icon className="size-5" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border pt-4">
        <div className="flex items-center gap-3 px-2">
          <UserCircle2 className="size-10 shrink-0 text-blue-300" />
          <div className="min-w-0 text-sm leading-tight">
            <p className="text-muted">Welcome,</p>
            <p className="truncate font-medium" title={user.email}>
              {user.name}
            </p>
          </div>
        </div>
        <button
          onClick={() => void logout()}
          className="mt-4 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-foreground"
        >
          <LogOut className="size-4" />
          Logout
        </button>
      </div>
    </aside>
  );
}
