import { Suspense } from "react";
import { ChatWorkspace } from "@/components/chat/chat-workspace";

/**
 * /chat and /chat/[id] share this layout, so the workspace (and any answer being streamed) stays
 * mounted when a new chat gets its URL. The pages themselves render nothing.
 */
export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense>
        <ChatWorkspace />
      </Suspense>
      {children}
    </>
  );
}
