const MAX_EVENTS = 8;
const events: string[] = [];

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function sanitizeTag(raw: string, maxLen: number): string {
  return raw
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Records a short sanitized runtime breadcrumb in memory for optional user feedback diagnostics.
 * Never stores chat messages, full media URLs, room passwords, or credentials.
 */
export function recordDiagnosticEvent(tag: string, detail?: string | null) {
  const cleanTag = sanitizeTag(tag, 32);
  if (!cleanTag) return;
  const cleanDetail = detail ? sanitizeTag(detail, 72) : '';
  const d = new Date();
  const stamp = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  const line = cleanDetail ? `${stamp} ${cleanTag}: ${cleanDetail}` : `${stamp} ${cleanTag}`;
  if (events[events.length - 1] === line) return;
  events.push(line);
  if (events.length > MAX_EVENTS) events.shift();
}

export function getDiagnosticEvents(): string[] {
  return [...events];
}
