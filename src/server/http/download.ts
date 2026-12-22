/** A Content-Disposition value that keeps non-English file names intact. */
export function disposition(kind: "inline" | "attachment", name: string): string {
  const safe = encodeURIComponent(name.replace(/[\\/:*?"<>|]/g, "-")).replace(/['()]/g, escape);
  return `${kind}; filename*=UTF-8''${safe}`;
}
