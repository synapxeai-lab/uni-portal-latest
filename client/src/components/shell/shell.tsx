import type { ReactNode } from "react";

import { TooltipProvider } from "@/components/ui/tooltip";
import { SearchDialogProvider } from "@/features/search/context/search-dialog-context";
import { GlobalSearchDialog } from "@/features/search/components/global-search-dialog";
import { UnreadCountProvider } from "@/features/notifications/context/unread-count-context";
import { isSalesRole, type UserRole } from "@portal/shared/enums";

import { Header } from "./header";
import { MobileNav } from "./mobile-nav";
import { getVisibleSections, homeFor } from "./nav-config";
import { Sidebar } from "./sidebar";
import { SidebarProvider } from "./sidebar-context";
import type { ShellUser } from "./user-menu";

interface ShellProps {
  user: ShellUser;
  initialUnreadCount: number;
  platformName?: string;
  children: ReactNode;
}

export function Shell({ user, initialUnreadCount, platformName, children }: ShellProps) {
  const sections = getVisibleSections(user.role as UserRole);
  const homeHref = homeFor(user.role);
  // Search covers classes, people and files, none of which Sales logins can open.
  const canSearch = !isSalesRole(user.role);

  return (
    <UnreadCountProvider initialCount={initialUnreadCount}>
      <TooltipProvider delayDuration={200}>
        <SearchDialogProvider>
          <SidebarProvider>
            <a
              href="#main-content"
              className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Skip to main content
            </a>
            <div className="flex min-h-screen bg-background">
              <Sidebar sections={sections} homeHref={homeHref} platformName={platformName} />
              <MobileNav sections={sections} homeHref={homeHref} platformName={platformName} />
              <div className="flex min-w-0 flex-1 flex-col">
                <Header user={user} sections={sections} initialUnreadCount={initialUnreadCount} canSearch={canSearch} />
                <main
                  id="main-content"
                  tabIndex={-1}
                  className="flex-1 overflow-x-hidden outline-none"
                >
                  {children}
                </main>
              </div>
            </div>
            {canSearch ? <GlobalSearchDialog userKey={user.email ?? "anonymous"} /> : null}
          </SidebarProvider>
        </SearchDialogProvider>
      </TooltipProvider>
    </UnreadCountProvider>
  );
}

export type { ShellUser };
