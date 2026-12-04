import { UploadCard } from "@/components/dashboard/upload-card";
import { DocumentsTable } from "@/components/documents/documents-table";
import { UploadButton } from "@/components/documents/upload-button";

export default function DocumentsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My Documents</h1>
          <p className="mt-1 text-muted">Upload, browse and manage your document library.</p>
        </div>
        <UploadButton />
      </header>
      <div className="grid gap-4 xl:grid-cols-3">
        <UploadCard />
        <div className="xl:col-span-2">
          <DocumentsTable />
        </div>
      </div>
    </div>
  );
}
