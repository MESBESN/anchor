import { normalizeAnalysis, type NoteAnalysis } from "@/lib/notes";

export type AnalyzeNoteResult =
  | { ok: true; analysis: NoteAnalysis }
  | { ok: false; code: "EMPTY" | "NOT_CONFIGURED" | "PROVIDER_ERROR"; error: string };

const SYSTEM_PROMPT = [
  "You are a sharp, intellectually honest thinking partner for personal field notes.",
  "Read the user's note and identify the distinct topic(s) or claim(s) they wrote about.",
  "If the note focuses on a single topic, return exactly 1 item in `topics`. If it covers multiple distinct topics, return one item per topic (at most 6).",
  "For each topic provide:",
  "- `topicName`: concise, recognizable topic name (2-7 words) suitable as a heading and for looking up talks/videos.",
  "- `youtubeQuery`: focused search phrase for YouTube videos/lectures on this topic.",
  "- `yourTake`: 1 clear sentence summarizing what the user's note argues or observes about this topic.",
  "- `supporting`: 2-4 sentences steelmanning the user's view with strong reasoning, evidence, or examples.",
  "- `opposing`: 2-4 sentences steelmanning the strongest counter-arguments, blind spots, or opposing schools of thought.",
  "- `balanced`: 2-4 sentences giving the mainstream/average consensus or nuanced middle-ground view in the field.",
  "Write all text values in the same language as the user's note, while keeping JSON property names exactly as specified.",
  "Return strict JSON only, matching: {\"topics\":[{\"topicName\":string,\"youtubeQuery\":string,\"yourTake\":string,\"supporting\":string,\"opposing\":string,\"balanced\":string}]}",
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

function buildUserPrompt(input: { field: string; title: string; body: string }): string {
  const parts: string[] = [];
  if (input.field.trim()) parts.push(`Field: ${input.field.trim()}`);
  if (input.title.trim()) parts.push(`Title: ${input.title.trim()}`);
  parts.push(`Notes:\n${input.body.trim().slice(0, 24_000)}`);
  return parts.join("\n\n");
}

async function runGemini(
  apiKey: string,
  model: string,
  userPrompt: string,
): Promise<{ analysis?: NoteAnalysis; error?: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.5,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { error: `Gemini (${model}) returned ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ""}` };
  }

  const data = (await res.json().catch(() => null)) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  } | null;
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const analysis = normalizeAnalysis(text, { provider: "Gemini", model });
  if (!analysis) return { error: `Gemini (${model}) returned unreadable output.` };
  return { analysis };
}

async function runOpenAiCompatible(params: {
  provider: string;
  endpoint: string;
  apiKey: string;
  model: string;
  userPrompt: string;
  extraHeaders?: Record<string, string>;
}): Promise<{ analysis?: NoteAnalysis; error?: string }> {
  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...params.extraHeaders,
    },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model: params.model,
      temperature: 0.5,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: params.userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { error: `${params.provider} (${params.model}) returned ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ""}` };
  }

  const data = (await res.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: string } }>;
  } | null;
  const text = data?.choices?.[0]?.message?.content ?? "";
  const analysis = normalizeAnalysis(text, { provider: params.provider, model: params.model });
  if (!analysis) return { error: `${params.provider} (${params.model}) returned unreadable output.` };
  return { analysis };
}

/**
 * Analyzes a note using whichever free AI key is configured in the environment:
 * 1) GEMINI_API_KEY (Google AI Studio free tier, gemini-2.5-flash -> gemini-2.5-flash-lite)
 * 2) GROQ_API_KEY (Groq free tier, llama-3.3-70b-versatile)
 * 3) OPENROUTER_API_KEY (OpenRouter free models)
 */
export async function analyzeThoughtNote(input: {
  field: string;
  title: string;
  body: string;
}): Promise<AnalyzeNoteResult> {
  if (input.body.trim().length < 10) {
    return { ok: false, code: "EMPTY", error: "Write at least a sentence or two before analyzing." };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();

  if (!geminiKey && !groqKey && !openRouterKey) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error:
        "No free AI key is configured yet. Add GEMINI_API_KEY (free at aistudio.google.com/apikey) or GROQ_API_KEY (free at console.groq.com/keys) to web/.env.local and Vercel env vars.",
    };
  }

  const userPrompt = buildUserPrompt(input);
  const failures: string[] = [];

  if (geminiKey) {
    const primary = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const models = primary === "gemini-2.5-flash-lite" ? [primary] : [primary, "gemini-2.5-flash-lite"];
    for (const model of models) {
      try {
        const res = await runGemini(geminiKey, model, userPrompt);
        if (res.analysis) return { ok: true, analysis: res.analysis };
        if (res.error) failures.push(res.error);
      } catch (e) {
        failures.push(`Gemini (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`);
      }
    }
  }

  if (groqKey) {
    const model = process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile";
    try {
      const res = await runOpenAiCompatible({
        provider: "Groq",
        endpoint: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        model,
        userPrompt,
      });
      if (res.analysis) return { ok: true, analysis: res.analysis };
      if (res.error) failures.push(res.error);
    } catch (e) {
      failures.push(`Groq (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`);
    }
  }

  if (openRouterKey) {
    const primary = process.env.OPENROUTER_MODEL?.trim() || "meta-llama/llama-3.3-70b-instruct:free";
    const models = primary === "openrouter/free" ? [primary] : [primary, "openrouter/free"];
    for (const model of models) {
      try {
        const res = await runOpenAiCompatible({
          provider: "OpenRouter",
          endpoint: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: openRouterKey,
          model,
          userPrompt,
          extraHeaders: { "X-Title": "Anchor Notes" },
        });
        if (res.analysis) return { ok: true, analysis: res.analysis };
        if (res.error) failures.push(res.error);
      } catch (e) {
        failures.push(`OpenRouter (${model}) request failed: ${e instanceof Error ? e.message : "network error"}`);
      }
    }
  }

  return {
    ok: false,
    code: "PROVIDER_ERROR",
    error: failures[0] || "Could not reach the AI provider right now. Try again shortly.",
  };
}
