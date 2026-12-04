import { z } from "zod";

export const listDocumentsQuery = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.enum(["PDF", "DOCX", "TXT", "PPTX"]).optional(),
  status: z.enum(["UPLOADED", "PROCESSING", "READY", "FAILED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListDocumentsQuery = z.infer<typeof listDocumentsQuery>;

export const documentIdParam = z.object({ id: z.string().min(1).max(64) });

export const pagesQuery = z.object({
  from: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const summaryBody = z.object({ length: z.enum(["brief", "standard", "detailed"]).default("standard") });

export const exportQuery = z.object({ format: z.enum(["md", "docx"]).default("md") });
