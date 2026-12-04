"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, UserCircle2, X } from "lucide-react";
import { Logo } from "./logo";
import { isActive, nav } from "./sidebar";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";

/** Shown below the lg breakpoint, where the sidebar is hidden: logo + a slide-in navigation drawer. */
export function MobileHeader() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Close on navigation and on Escape; lock background scrolling while open
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <>
      <header className="glass sticky top-0 z-20 flex items-center justify-between border-x-0 border-t-0 px-4 py-3 lg:hidden print:hidden">
        <Link href="/">
          <Logo />
        </Link>
        <button
          onClick={() => setOpen(true)}
          className="grid size-10 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-foreground"
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-nav"
        >
          <Menu className="size-5" />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <nav
            id="mobile-nav"
            className="glass absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-y-0 border-l-0 px-4 py-5"
          >
            <div className="flex items-center justify-between px-2">
              <Logo />
              <button
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-foreground"
                aria-label="Close menu"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-6 flex flex-1 flex-col gap-1 overflow-y-auto">
              {nav.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted hover:bg-white/5 hover:text-foreground",
                    isActive(pathname, href) && "bg-primary text-white hover:bg-primary hover:text-white"
                  )}
                  aria-current={isActive(pathname, href) ? "page" : undefined}
                >
                  <Icon className="size-5" />
                  {label}
                </Link>
              ))}
            </div>
            <div className="border-t border-border pt-4">
              <div className="flex items-center gap-3 px-2 text-sm">
                <UserCircle2 className="size-9 shrink-0 text-blue-300" />
                <span className="min-w-0 truncate font-medium" title={user.email}>
                  {user.name}
                </span>
              </div>
              <button
                onClick={() => void logout()}
                className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-foreground"
              >
                <LogOut className="size-4" /> Logout
              </button>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
