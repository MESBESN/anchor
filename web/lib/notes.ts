export type NoteTopicAnalysis = {
  topicName: string;
  youtubeQuery: string;
  yourTake: string;
  supporting: string;
  opposing: string;
  balanced: string;
};

export type NoteAnalysis = {
  topics: NoteTopicAnalysis[];
  provider: string;
  model: string;
  analyzedAt: string;
};

export type ThoughtNote = {
  client_id: string;
  field: string;
  title: string;
  body: string;
  analysis: NoteAnalysis | null;
  analyzed_body_hash: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type NoteWritePayload = {
  clientId: string;
  field: string;
  title: string;
  body: string;
  createdAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
};

const MAX_FIELD_LEN = 120;
const MAX_TITLE_LEN = 200;
const MAX_BODY_LEN = 40_000;
const MAX_TOPICS = 6;

const utf8Encoder = new TextEncoder();

/**
 * Deterministic 64-bit FNV-1a (two independent 32-bit lanes) over UTF-8 bytes
 * of normalized field + body. Mirrored verbatim in Android's NotesMath.kt so
 * both clients agree on whether an existing analysis is stale.
 */
export function noteContentHash(field: string, body: string): string {
  const normalized = `${field.trim().toLowerCase()}\n${body.trim()}`;
  const bytes = utf8Encoder.encode(normalized);
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x9e3779b9 | 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff;
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= b ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${p1}${p2}`;
}

/** True when the note was edited in field or body after its current analysis ran. */
export function isAnalysisStale(
  note: Pick<ThoughtNote, "field" | "body" | "analysis" | "analyzed_body_hash">,
): boolean {
  if (!note.analysis || !note.analyzed_body_hash) return false;
  return note.analyzed_body_hash !== noteContentHash(note.field, note.body);
}

/** Direct YouTube search URL for watching videos about a detected topic. */
export function youtubeSearchUrl(
  topic: Pick<NoteTopicAnalysis, "topicName" | "youtubeQuery">,
): string {
  const q = topic.youtubeQuery.trim() || topic.topicName.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

/** Concise fallback label when a note has no explicit title. */
export function noteDisplayTitle(
  note: Pick<ThoughtNote, "title" | "body" | "analysis">,
): string {
  const explicit = note.title.trim();
  if (explicit) return explicit;
  const firstTopic = note.analysis?.topics?.[0]?.topicName?.trim();
  if (firstTopic) return firstTopic;
  const firstLine = note.body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return "Untitled note";
  return firstLine.length > 72 ? `${firstLine.slice(0, 71).trimEnd()}…` : firstLine;
}

/** Sorted unique non-empty fields across all notes. */
export function extractFields(notes: Pick<ThoughtNote, "field">[]): string[] {
  const seen = new Map<string, string>();
  for (const n of notes) {
    const trimmed = n.field.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) seen.set(key, trimmed);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (match) return match[1].trim();
  // If the model wrapped JSON with brief prose, extract the outermost object.
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function cleanText(v: unknown, maxLen: number): string {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, maxLen);
}

/**
 * Normalizes AI output (object or JSON string, possibly fenced) into a
 * validated NoteAnalysis. Returns null if zero valid topics are present.
 */
export function normalizeAnalysis(
  raw: unknown,
  meta: { provider: string; model: string; analyzedAt?: string },
): NoteAnalysis | null {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(stripCodeFences(raw));
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const rawTopics = Array.isArray(obj.topics) ? obj.topics : [];

  const topics: NoteTopicAnalysis[] = [];
  for (const item of rawTopics) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const t = item as Record<string, unknown>;
    const topicName = cleanText(t.topicName ?? t.topic_name ?? t.topic, 140);
    const supporting = cleanText(t.supporting ?? t.support ?? t.pro, 2000);
    const opposing = cleanText(t.opposing ?? t.oppose ?? t.con, 2000);
    const balanced = cleanText(t.balanced ?? t.average ?? t.neutral, 2000);
    const yourTake = cleanText(t.yourTake ?? t.your_take ?? t.summary, 600);
    const youtubeQuery = cleanText(t.youtubeQuery ?? t.youtube_query, 160) || topicName;

    if (!topicName || !supporting || !opposing || !balanced) continue;
    topics.push({
      topicName,
      youtubeQuery,
      yourTake,
      supporting,
      opposing,
      balanced,
    });
    if (topics.length >= MAX_TOPICS) break;
  }

  if (topics.length === 0) return null;

  return {
    topics,
    provider: cleanText(obj.provider, 40) || meta.provider,
    model: cleanText(obj.model, 80) || meta.model,
    analyzedAt: cleanText(obj.analyzedAt, 64) || meta.analyzedAt || new Date().toISOString(),
  };
}

/** Validates an incoming note write/sync payload. Returns null if malformed. */
export function readNotePayload(raw: unknown): NoteWritePayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const clientId = cleanText(o.clientId ?? o.client_id, 120);
  if (!clientId) return null;

  const field = cleanText(o.field, MAX_FIELD_LEN);
  const title = cleanText(o.title, MAX_TITLE_LEN);
  const body = typeof o.body === "string" ? o.body.slice(0, MAX_BODY_LEN) : "";

  const parseIso = (v: unknown): string | null => {
    if (typeof v !== "string" || !v.trim()) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  const createdAt = parseIso(o.createdAt ?? o.created_at);
  const updatedAt = parseIso(o.updatedAt ?? o.updated_at) ?? new Date().toISOString();
  const deletedAt = parseIso(o.deletedAt ?? o.deleted_at);

  return { clientId, field, title, body, createdAt, updatedAt, deletedAt };
}
