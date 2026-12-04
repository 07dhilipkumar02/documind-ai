import type { Request, Response } from "express";
import * as documentService from "../services/document.service.js";
import * as summaryService from "../services/summary.service.js";
import { summaryReport } from "../services/export.service.js";
import { sendReport } from "../lib/report.js";
import { documentIdParam, exportQuery, listDocumentsQuery, pagesQuery, summaryBody } from "../validators/document.schema.js";

export async function upload(req: Request, res: Response) {
  const document = await documentService.createFromUpload(req.user!.id, req.file!);
  res.status(201).json({ document });
}

export async function list(req: Request, res: Response) {
  res.json(await documentService.list(req.user!.id, listDocumentsQuery.parse(req.query)));
}

export async function stats(req: Request, res: Response) {
  res.json(await documentService.stats(req.user!.id));
}

export async function get(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  res.json({ document: await documentService.get(req.user!.id, id) });
}

/** Streams the original file. `?download=1` forces a download, otherwise it opens inline. */
export async function file(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  const { doc, absPath } = await documentService.getFile(req.user!.id, id);

  const download = req.query.download === "1";
  const encoded = encodeURIComponent(doc.originalName);
  const asciiFallback = doc.originalName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  res.setHeader(
    "Content-Disposition",
    `${download ? "attachment" : "inline"}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`
  );
  res.type(doc.type === "TXT" ? "text/plain; charset=utf-8" : doc.mimeType);
  res.setHeader("Cache-Control", "private, max-age=0, must-revalidate");

  await new Promise<void>((resolve, reject) =>
    res.sendFile(absPath, (err) => {
      if (!err) return resolve();
      if ((err as NodeJS.ErrnoException).code === "ENOENT" && !res.headersSent) {
        res.status(410).json({ error: "The stored file is missing. Please re-upload this document." });
        return resolve();
      }
      reject(err);
    })
  );
}

export async function remove(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  await documentService.remove(req.user!.id, id);
  res.status(204).end();
}

export async function reprocess(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  res.status(202).json({ document: await documentService.reprocess(req.user!.id, id) });
}

export async function pages(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  const { from, limit } = pagesQuery.parse(req.query);
  res.json(await documentService.pages(req.user!.id, id, from, limit));
}

/** (Re)generates the AI summary now and returns the updated document. */
export async function summarize(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  const { length } = summaryBody.parse(req.body ?? {});
  await summaryService.summarizeNow(req.user!.id, id, length);
  res.json({ document: await documentService.get(req.user!.id, id) });
}

export async function exportSummary(req: Request, res: Response) {
  const { id } = documentIdParam.parse(req.params);
  const { format } = exportQuery.parse(req.query);
  const report = await summaryReport(req.user!.id, id);
  await sendReport(res, report.blocks, { ...report, format });
}
