"use client";

import { CloudUpload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUploads } from "./upload-provider";

export function UploadButton() {
  const { openPicker } = useUploads();
  return (
    <Button size="lg" onClick={openPicker}>
      <CloudUpload /> Upload Document
    </Button>
  );
}
