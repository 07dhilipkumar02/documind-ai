import { Sidebar } from "@/components/layout/sidebar";
import { MobileHeader } from "@/components/layout/mobile-header";
import { AuthProvider } from "@/components/auth/auth-provider";
import { UploadProvider } from "@/components/documents/upload-provider";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <UploadProvider>
        <div className="flex min-h-screen">
          <Sidebar />
          <div className="min-w-0 flex-1">
            <MobileHeader />
            <main className="px-4 py-6 sm:px-8 lg:py-8">{children}</main>
          </div>
        </div>
      </UploadProvider>
    </AuthProvider>
  );
}
