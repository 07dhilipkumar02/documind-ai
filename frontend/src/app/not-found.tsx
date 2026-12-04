import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-4 text-center">
      <div>
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-blue-500/15">
          <FileQuestion className="size-7 text-blue-300" />
        </div>
        <h1 className="mt-4 text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted">The page you&apos;re looking for doesn&apos;t exist or was moved.</p>
        <Link href="/" className="mt-6 inline-block rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-hover">
          Go to dashboard
        </Link>
      </div>
    </main>
  );
}
