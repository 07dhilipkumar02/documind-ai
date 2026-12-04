import { UploadCard } from "@/components/dashboard/upload-card";
import { AskCard } from "@/components/dashboard/ask-card";
import { DocumentViewer } from "@/components/dashboard/document-viewer";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { RecentDocuments } from "@/components/dashboard/recent-documents";
import { StatsOverview, StatsProvider } from "@/components/dashboard/stats-overview";
import { CitationProvider } from "@/components/dashboard/citation-context";
import { WelcomeHeader } from "@/components/dashboard/welcome-header";
import { UploadButton } from "@/components/documents/upload-button";

export default function DashboardPage() {
  return (
    <StatsProvider>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <WelcomeHeader />
          <UploadButton />
        </header>

        <StatsOverview />

        <CitationProvider>
          <section className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <UploadCard />
            <AskCard />
            <DocumentViewer />
          </section>
        </CitationProvider>

        <section className="grid gap-4 xl:grid-cols-5">
          <div className="xl:col-span-3">
            <ActivityChart />
          </div>
          <div className="xl:col-span-2">
            <RecentDocuments limit={4} />
          </div>
        </section>
      </div>
    </StatsProvider>
  );
}
