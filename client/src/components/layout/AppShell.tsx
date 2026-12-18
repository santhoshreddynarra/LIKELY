import { useState, type ReactNode } from "react";
import { Navbar } from "./Navbar";
import { Sidebar, type WorkspaceSection } from "./Sidebar";

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  children: ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  children
}: AppShellProps) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <Navbar
        showSidebarTrigger
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
      />
      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
