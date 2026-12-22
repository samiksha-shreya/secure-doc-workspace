export const ACCEPTED_EXTENSIONS = [".txt", ".md", ".docx"];
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "2 MB";

/** Images and attachments. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_FILE_LABEL = "4 MB";

/** Uploaded file documents (PDF, CSV, TXT). */
export const DOCUMENT_FILE_EXTENSIONS = [".pdf", ".csv", ".txt"] as const;
export const MAX_DOCUMENT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_FILE_LABEL = "5 MB";
