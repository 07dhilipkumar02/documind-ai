"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SourceViewer } from "@/components/viewer/source-viewer";
import { useCitation } from "./citation-context";

export function DocumentViewer() {
  const { selected } = useCitation();
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Document Viewer</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <SourceViewer
          source={selected}
          className="max-h-[560px] flex-1"
          emptyText="Ask a question. The cited page will appear here with the passage highlighted."
        />
      </CardContent>
    </Card>
  );
}
