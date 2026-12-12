import { normalizeAnalysis, type NoteAnalysis } from "@/lib/notes";

export type AnalyzeNoteResult =
  | { ok: true; analysis: NoteAnalysis }
  | { ok: false; code: "EMPTY" | "NOT_CONFIGURED" | "PROVIDER_ERROR"; error: string };

const TOTAL_BUDGET_MS = 52_000;
const PER_ATTEMPT_MAX_MS = 22_000;
const MIN_ATTEMPT_MS = 4_000;

const SYSTEM_PROMPT = [
  "You are an incisive, intellectually honest thinking partner for personal field notes.",
  "Read the user's note and identify the distinct topic(s) or claim(s) they wrote about.",
  "If the note focuses on a single topic, return exactly 1 item in `topics`. If it covers multiple distinct topics, return one item per topic (at most 6).",
  "Be sharp, specific, and non-generic: name relevant theoretical frameworks, mechanisms, or well-known thinkers where helpful (never fabricate quotes, studies, or citations).",
  "For each topic provide:",
  "- `topicName`: concise, recognizable topic name (2-7 words) suitable as a heading and for looking up talks/videos.",
  "- `youtubeQuery`: high-signal search phrase for a substantive YouTube lecture, debate, or deep-dive on this topic.",
  "- `yourTake`: 1-2 crisp sentences capturing the core claim or observation in the user's note and any key implicit assumption it relies on.",
  "- `supporting`: 2-4 sentences steelmanning the user's view at its strongest—giving the best mechanism, historical or real-world pattern, or conceptual argument in its favor.",
  "- `opposing`: 2-4 sentences giving the strongest genuine counter-argument, empirical boundary condition, or rival school of thought—identifying the real crux of disagreement rather than a strawman.",
  "- `balanced`: 2-4 sentences synthesizing where serious thinkers or domain consensus actually land, including the conditions under which each side holds.",
  "Write all text values in the same language as the user's note, while keeping JSON property names exactly as specified.",
  'Return strict JSON only, matching: {"topics":[{"topicName":string,"youtubeQuery":string,"yourTake":string,"supporting":string,"opposing":string,"balanced":string}]}',
].join("\n");

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    topics: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          topicName: { type: "STRING" },
          youtubeQuery: { type: "STRING" },
          yourTake: { type: "STRING" },
          supporting: { type: "STRING" },
          opposing: { type: "STRING" },
          balanced: { type: "STRING" },
        },
        required: ["topicName", "youtubeQuery", "yourTake", "supporting", "opposing", "balanced"],
      },
    },
  },
  required: ["topics"],
};

export function supportsGeminiThinkingLevel(model: string): boolean {
  const m = model.trim().toLowerCase();
  if (!m.startsWith("gemini-")) return false;
  return /^gemini-(?:4|[3-9]\.|3-)/i.test(m);
}

export function extractGeminiText(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const candidates = (data as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return "";
  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p): p is { text: string; thought?: boolean } => {
      if (!p || typeof p !== "object") return false;
      const part = p as { text?: unknown; thought?: unknown };
      return part.thought !== true && typeof part.text === "string";
    })
    .map((p) => p.text)
    .join("");
}

export function buildModelList(preferred: string | undefined, defaults: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [preferred, ...defaults]) {
    const m = raw?.trim();
    if (!m || seen.has(m)) continue;
    seen.add(m);
    out.push(m);
  }
  return out;
}

function attemptTimeoutMs(deadline: number): number | null {
  const remaining = deadline - Date.now();
  if (remaining < MIN_ATTEMPT_MS) return null;
  return Math.min(PER_ATTEMPT_MAX_MS, remaining);
}

function buildUserPrompt(input: { field: string; title: string; body: string }): string {
  const parts: string[] = [];
  if (input.field.trim()) parts.push(`Field: ${input.field.trim()}`);
  if (input.title.trim()) parts.push(`Title: ${input.title.trim()}`);
  parts.push(`Notes:\n${input.body.trim().slice(0, 24_000)}`);
  return parts.join("\n\n");
}

type ProviderAttemptResult = {
  provider: string;
  analysis?: NoteAnalysis;
  error?: string;
  status?: number;
  stopProvider?: boolean;
};

async function runGeminiOnce(params: {
  apiKey: string;
  model: string;
  userPrompt: string;
  useThinkingLevel: boolean;
  timeoutMs: number;
}): Promise<ProviderAttemptResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
  const generationConfig: Record<string, unknown> = {
    temperature: 0.6,
    responseMimeType: "application/json",
    responseSchema: GEMINI_RESPONSE_SCHEMA,
  };
  if (params.useThinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel: "medium" };
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    signal: AbortSignal.timeout(params.timeoutMs),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
      generationConfig,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return {
      provider: "Gemini",
      status: res.status,
      stopProvider: res.status === 401 || res.status === 403,
      error: `Gemini (${params.model}) returned ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ""}`,
    };
  }

  const data = await res.json().catch(() => null);
  const text = extractGeminiText(data);
  const analysis = normalizeAnalysis(text, { provider: "Gemini", model: params.model });
  if (!analysis) {
    return { provider: "Gemini", error: `Gemini (${params.model}) returned unreadable output.` };
  }
  return { provider: "Gemini", analysis };
}

async function runGemini(params: {
  apiKey: string;
  model: string;
  userPrompt: string;
  deadline: number;
}): Promise<ProviderAttemptResult> {
  const timeoutMs = attemptTimeoutMs(params.deadline);
  if (!timeoutMs) return { provider: "Gemini", error: "Gemini timed out within request budget." };

  const useThinking = supportsGeminiThinkingLevel(params.model);
  const first = await runGeminiOnce({
    apiKey: params.apiKey,
    model: params.model,
    userPrompt: params.userPrompt,
    useThinkingLevel: useThinking,
    timeoutMs,
  });

  if (first.status === 400 && useThinking) {
    const retryTimeout = attemptTimeoutMs(params.deadline);
    if (retryTimeout) {
      return runGeminiOnce({
        apiKey: params.apiKey,
        model: params.model,
        userPrompt: params.userPrompt,
        useThinkingLevel: false,
        timeoutMs: retryTimeout,
      });
    }
  }
  return first;
}

async function runOpenAiCompatibleOnce(params: {
  provider: string;
  endpoint: string;
  apiKey: string;
  model: string;
  userPrompt: string;
  useResponseFormat: boolean;
  timeoutMs: number;
  extraHeaders?: Record<string, string>;
}): Promise<ProviderAttemptResult> {
  const payload: Record<string, unknown> = {
    model: params.model,
    temperature: 0.6,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: params.userPrompt },
    ],
  };
  if (params.useResponseFormat) {
    payload.response_format = { type: "json_object" };
  }

  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...params.extraHeaders,
    },
    signal: AbortSignal.timeout(params.timeoutMs),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return {
      provider: params.provider,
      status: res.status,
      stopProvider: res.status === 401 || res.status === 403,
      error: `${params.provider} (${params.model}) returned ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ""}`,
    };
  }

  const data = (await res.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: string } }>;
  } | null;
  const text = data?.choices?.[0]?.message?.content ?? "";
  const analysis = normalizeAnalysis(text, { provider: params.provider, model: params.model });
  if (!analysis) {
    return {
      provider: params.provider,
      error: `${params.provider} (${params.model}) returned unreadable output.`,
    };
  }
  return { provider: params.provider, analysis };
}

async function runOpenAiCompatible(params: {
  provider: string;
  endpoint: string;
  apiKey: string;
  model: string;
  userPrompt: string;
  deadline: number;
  preferResponseFormat: boolean;
  stopOnPaymentRequired?: boolean;
  extraHeaders?: Record<string, string>;
}): Promise<ProviderAttemptResult> {
  const timeoutMs = attemptTimeoutMs(params.deadline);
  if (!timeoutMs) {
    return { provider: params.provider, error: `${params.provider} timed out within request budget.` };
  }

  const first = await runOpenAiCompatibleOnce({
    provider: params.provider,
    endpoint: params.endpoint,
    apiKey: params.apiKey,
    model: params.model,
    userPrompt: params.userPrompt,
    useResponseFormat: params.preferResponseFormat,
    timeoutMs,
    extraHeaders: params.extraHeaders,
  });

  if (params.stopOnPaymentRequired && first.status === 402) {
    return { ...first, stopProvider: true };
  }

  if (first.status === 400 && params.preferResponseFormat) {
    const retryTimeout = attemptTimeoutMs(params.deadline);
    if (retryTimeout) {
      const retry = await runOpenAiCompatibleOnce({
        provider: params.provider,
        endpoint: params.endpoint,
        apiKey: params.apiKey,
        model: params.model,
        userPrompt: params.userPrompt,
        useResponseFormat: false,
        timeoutMs: retryTimeout,
        extraHeaders: params.extraHeaders,
      });
      if (params.stopOnPaymentRequired && retry.status === 402) {
        return { ...retry, stopProvider: true };
      }
      return retry;
    }
  }

  return first;
}

function summarizeFailures(failures: Array<{ provider: string; error: string }>): string {
  const byProvider = new Map<string, string>();
  for (const f of failures) {
    if (!byProvider.has(f.provider)) byProvider.set(f.provider, f.error);
  }
  const combined = Array.from(byProvider.values()).join(" | ");
  if (!combined) return "Could not reach the AI provider right now. Try again shortly.";
  return combined.length > 300 ? `${combined.slice(0, 297)}...` : combined;
}

/**
 * Analyzes a note using free AI providers with resilient fallbacks:
 * 1) GEMINI_API_KEY (Google AI Studio free tier: gemini-4-hydrogen -> gemini-3.8-flash -> gemini-3.6-flash -> gemini-3.5-flash-lite -> gemini-2.5-flash)
 * 2) GROQ_API_KEY (Groq free tier: openai/gpt-oss-120b -> qwen/qwen3.8-27b -> openai/gpt-oss-20b)
 * 3) OPENROUTER_API_KEY (OpenRouter free router: openrouter/free)
 * 4) Vercel AI Gateway $0 models (AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN)
 */
export async function analyzeThoughtNote(input: {
  field: string;
  title: string;
  body: string;
  oidcToken?: string | null;
}): Promise<AnalyzeNoteResult> {
  if (input.body.trim().length < 10) {
    return { ok: false, code: "EMPTY", error: "Write at least a sentence or two before analyzing." };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const gatewayToken =
    process.env.AI_GATEWAY_API_KEY?.trim() ||
    input.oidcToken?.trim() ||
    process.env.VERCEL_OIDC_TOKEN?.trim();

  if (!geminiKey && !groqKey && !openRouterKey && !gatewayToken) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error:
        "No free AI key is configured yet. Add GEMINI_API_KEY (free at aistudio.google.com/apikey), GROQ_API_KEY (free at console.groq.com/keys), or OPENROUTER_API_KEY (free at openrouter.ai/keys) to web/.env.local and Vercel env vars.",
    };
  }

  const userPrompt = buildUserPrompt(input);
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const failures: Array<{ provider: string; error: string }> = [];

  if (geminiKey) {
    const models = buildModelList(process.env.GEMINI_MODEL, [
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
    ]);
    for (const model of models) {
      if (!attemptTimeoutMs(deadline)) break;
      try {
        const res = await runGemini({ apiKey: geminiKey, model, userPrompt, deadline });
        if (res.analysis) return { ok: true, analysis: res.analysis };
        if (res.error) failures.push({ provider: "Gemini", error: res.error });
        if (res.stopProvider) break;
      } catch (e) {
        failures.push({
          provider: "Gemini",
          error: `Gemini (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`,
        });
      }
    }
  }

  if (groqKey) {
    const models = buildModelList(process.env.GROQ_MODEL, [
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
      "openai/gpt-oss-20b",
    ]);
    for (const model of models) {
      if (!attemptTimeoutMs(deadline)) break;
      try {
        const res = await runOpenAiCompatible({
          provider: "Groq",
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqKey,
          model,
          userPrompt,
          deadline,
          preferResponseFormat: true,
        });
        if (res.analysis) return { ok: true, analysis: res.analysis };
        if (res.error) failures.push({ provider: "Groq", error: res.error });
        if (res.stopProvider) break;
      } catch (e) {
        failures.push({
          provider: "Groq",
          error: `Groq (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`,
        });
      }
    }
  }

  if (openRouterKey) {
    const models = buildModelList(process.env.OPENROUTER_MODEL, ["openrouter/free"]);
    for (const model of models) {
      if (!attemptTimeoutMs(deadline)) break;
      const isFreeVariant = model === "openrouter/free" || model.endsWith(":free");
      try {
        const res = await runOpenAiCompatible({
          provider: "OpenRouter",
          endpoint: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: openRouterKey,
          model,
          userPrompt,
          deadline,
          preferResponseFormat: !isFreeVariant,
          extraHeaders: { "X-Title": "Anchor Notes" },
        });
        if (res.analysis) return { ok: true, analysis: res.analysis };
        if (res.error) failures.push({ provider: "OpenRouter", error: res.error });
        if (res.stopProvider) break;
      } catch (e) {
        failures.push({
          provider: "OpenRouter",
          error: `OpenRouter (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`,
        });
      }
    }
  }

  if (gatewayToken) {
    const models = buildModelList(process.env.AI_GATEWAY_MODEL, [
      "nvidia/nemotron-3.5-lightning-free",
      "meta/muse-ember-1.1",
    ]);
    for (const model of models) {
      if (!attemptTimeoutMs(deadline)) break;
      try {
        const res = await runOpenAiCompatible({
          provider: "AI Gateway",
          endpoint: "https://ai-gateway.vercel.sh/v1/chat/completions",
          apiKey: gatewayToken,
          model,
          userPrompt,
          deadline,
          preferResponseFormat: false,
          stopOnPaymentRequired: true,
        });
        if (res.analysis) return { ok: true, analysis: res.analysis };
        if (res.error) failures.push({ provider: "AI Gateway", error: res.error });
        if (res.stopProvider) break;
      } catch (e) {
        failures.push({
          provider: "AI Gateway",
          error: `AI Gateway (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`,
        });
      }
    }
  }

  if (failures.length > 0) {
    console.error("[notes/analyze] providers failed:", failures);
  }

  return {
    ok: false,
    code: "PROVIDER_ERROR",
    error: summarizeFailures(failures),
  };
}
