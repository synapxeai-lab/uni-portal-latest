import { randomUUID } from "node:crypto";

import { sanitizeFileName } from "./file-service";
import { getStorageProvider } from "./index";

/** What a record keeps about one stored file (StudentDocument, AssessmentFile). */
export interface StoredUpload {
  storageKey: string;
  fileName: string;
  mimeType: string;
  size: number;
}

/** Writes one already validated file under `folder/`; `mimeType` must be decided by the server. */
export async function storeUpload(folder: string, file: File, mimeType: string): Promise<StoredUpload> {
  const storageKey = `${folder}/${randomUUID()}-${sanitizeFileName(file.name)}`;
  const { size } = await getStorageProvider().upload(storageKey, Buffer.from(await file.arrayBuffer()));
  return { storageKey, fileName: file.name, mimeType, size };
}

/** Best-effort: a file that can't be removed never fails the change that made it unneeded. */
export async function deleteStoredUploads(storageKeys: string[]): Promise<void> {
  const results = await Promise.allSettled(storageKeys.map((key) => getStorageProvider().delete(key)));
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Could not delete a stored file:", result.reason);
    }
  }
}

/** Content-Disposition for a stored file: opens in the browser, or saves with `?download=1`. */
export function dispositionFor(fileName: string, download: boolean): string {
  // The plain name must be printable ASCII; browsers use the UTF-8 one.
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** Personal records: the browser must not keep a copy. */
export const PERSONAL_FILE_CACHE_CONTROL = "private, no-store";
