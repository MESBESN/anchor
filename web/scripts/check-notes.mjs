import assert from "node:assert/strict";
import {
  buildModelList,
  extractGeminiText,
  supportsGeminiThinkingLevel,
} from "../lib/noteAi.ts";
import {
  extractFields,
  isAnalysisStale,
  noteContentHash,
  noteDisplayTitle,
  normalizeAnalysis,
  readNotePayload,
  youtubeSearchUrl,
} from "../lib/notes.ts";

// Hash determinism & normalization
const h1 = noteContentHash(" Philosophy ", "  Stoicism teaches control. ");
const h2 = noteContentHash("philosophy", "Stoicism teaches control.");
assert.equal(h1, h2);
assert.equal(h1.length, 16);
assert.notEqual(h1, noteContentHash("Philosophy", "Stoicism teaches apathy."));
assert.notEqual(h1, noteContentHash("Economics", "Stoicism teaches control."));
assert.equal(noteContentHash("Economics", "Inflation is driven by demand and expectations."), "40d48365e06ad005");

// Single-topic & multi-topic normalization (including fenced JSON)
const singleRaw = `\`\`\`json
{
  "topics": [
    {
      "topicName": "Dichotomy of Control",
      "youtubeQuery": "",
      "yourTake": "Only intentions are truly ours.",
      "supporting": "Focusing on controllable actions lowers anxiety.",
      "opposing": "Rigidly splitting internal and external can minimize systemic constraints.",
      "balanced": "Most ethicists pair personal agency with realistic institutional awareness."
    }
  ]
}
\`\`\``;
const single = normalizeAnalysis(singleRaw, { provider: "Gemini", model: "gemini-2.5-flash" });
assert.ok(single);
assert.equal(single.topics.length, 1);
assert.equal(single.topics[0].youtubeQuery, "Dichotomy of Control");
assert.equal(single.provider, "Gemini");

const multi = normalizeAnalysis(
  {
    topics: [
      {
        topicName: "Demand-Pull Inflation",
        youtubeQuery: "Demand pull inflation explained",
        yourTake: "Excess demand lifts prices.",
        supporting: "Low rates and stimulus boost spending past supply.",
        opposing: "Supply shocks like energy often dominate.",
        balanced: "Both demand and supply factors interact over a cycle.",
      },
      {
        topicName: "Central Bank Credibility",
        youtubeQuery: "Central bank credibility inflation expectations",
        yourTake: "Expectations anchor future inflation.",
        supporting: "Credible targeting keeps wage-price spirals muted.",
        opposing: "Forward guidance fails when fiscal deficits dominate.",
        balanced: "Credibility helps at the margin alongside real-economy policy.",
      },
    ],
  },
  { provider: "Groq", model: "llama-3.3-70b-versatile" },
);
assert.ok(multi);
assert.equal(multi.topics.length, 2);

assert.equal(normalizeAnalysis("not json", { provider: "Gemini", model: "x" }), null);
assert.equal(normalizeAnalysis({ topics: [{ topicName: "Incomplete" }] }, { provider: "Gemini", model: "x" }), null);

// YouTube URL encoding
assert.equal(
  youtubeSearchUrl({ topicName: "Supply & Demand", youtubeQuery: "Supply & demand 101" }),
  "https://www.youtube.com/results?search_query=Supply%20%26%20demand%20101",
);

// Staleness detection
assert.equal(
  isAnalysisStale({
    field: "Economics",
    body: "Original note",
    analysis: multi,
    analyzed_body_hash: noteContentHash("Economics", "Original note"),
  }),
  false,
);
assert.equal(
  isAnalysisStale({
    field: "Economics",
    body: "Edited note",
    analysis: multi,
    analyzed_body_hash: noteContentHash("Economics", "Original note"),
  }),
  true,
);

// Display title & field extraction
assert.equal(noteDisplayTitle({ title: " My Note ", body: "Line 1", analysis: single }), "My Note");
assert.equal(noteDisplayTitle({ title: "", body: "Line 1", analysis: single }), "Dichotomy of Control");
assert.equal(noteDisplayTitle({ title: "", body: "\n  First real line\nSecond line", analysis: null }), "First real line");
assert.equal(noteDisplayTitle({ title: "", body: "   ", analysis: null }), "Untitled note");

assert.deepEqual(
  extractFields([{ field: " Philosophy " }, { field: "philosophy" }, { field: "Art" }, { field: "" }]),
  ["Art", "Philosophy"],
);

// Payload validation
assert.equal(readNotePayload(null), null);
assert.equal(readNotePayload({ title: "No client id" }), null);
const validPayload = readNotePayload({ clientId: "n1", field: " Art ", title: " Line ", body: "Hello" });
assert.ok(validPayload);
assert.equal(validPayload.field, "Art");
assert.equal(validPayload.title, "Line");

// noteAi helper checks
assert.equal(supportsGeminiThinkingLevel("gemini-4-hydrogen"), true);
assert.equal(supportsGeminiThinkingLevel("gemini-3.8-flash"), true);
assert.equal(supportsGeminiThinkingLevel("gemini-3-flash-preview"), true);
assert.equal(supportsGeminiThinkingLevel("gemini-2.5-flash"), false);
assert.equal(supportsGeminiThinkingLevel("gemini-2.5-flash-lite"), false);
assert.equal(supportsGeminiThinkingLevel("gemma-4-31b-it"), false);

assert.equal(
  extractGeminiText({
    candidates: [
      {
        content: {
          parts: [
            { thought: true, text: "Internal reasoning {not json}" },
            { text: '{"topics":[' },
            { thought: true, text: "more thinking" },
            { text: "]}" },
          ],
        },
      },
    ],
  }),
  '{"topics":[]}',
);
assert.equal(extractGeminiText(null), "");

assert.deepEqual(
  buildModelList(" gemini-3.8-flash ", ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash"]),
  ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-3.6-flash"],
);
assert.deepEqual(buildModelList(undefined, ["a", "a", "b"]), ["a", "b"]);

console.log("check-notes: ok");
