import Anthropic from "@anthropic-ai/sdk";
import { extractFromUrl } from "./url-extract";

export interface SmartAddProposalAgent {
  name: string;
  type: "person" | "organization" | "group";
  role: string;
}

export interface SmartAddProposalRelatedWork {
  title: string;
  year: number | null;
  medium: string;
  relationship:
    | "influence"
    | "adaptation"
    | "homage"
    | "remake"
    | "sequel"
    | "parody"
    | "spiritual_successor"
    | "movement"
    | "stylistic";
  rationale: string;
}

export interface SmartAddProposal {
  primaryWork: {
    title: string;
    year: number | null;
    medium: string;
    summary: string;
  };
  agents: SmartAddProposalAgent[];
  relatedWorks: SmartAddProposalRelatedWork[];
  confidence: "high" | "medium" | "low";
  notes: string;
  source: {
    url: string;
    fetchedTitle?: string;
    sourceType: string;
  };
}

const VALID_MEDIUMS = [
  "film",
  "book",
  "game",
  "tv",
  "music",
  "comic",
  "art",
  "essay",
  "poem",
  "play",
  "movement",
];

const TOOL_SCHEMA = {
  name: "extract_lineage_entities",
  description:
    "Extract a single primary creative work and its creators (and optionally other works it has a clear lineage relationship with) from the provided web content.",
  input_schema: {
    type: "object",
    properties: {
      primary_work: {
        type: "object",
        description:
          "The single creative work the URL is most clearly about. Skip if the page is not about a specific creative work.",
        properties: {
          title: { type: "string", description: "The work's title, exact." },
          year: {
            type: ["integer", "null"],
            description:
              "Year of release / publication / first performance. null if unknown.",
          },
          medium: {
            type: "string",
            enum: VALID_MEDIUMS,
            description:
              "Primary medium. 'movement' is for groups/traditions like 'French New Wave', not individual works.",
          },
          summary: {
            type: "string",
            description:
              "1-2 sentence editorial summary of what the work is and why it matters. Original phrasing — do not copy from the source.",
          },
        },
        required: ["title", "medium", "summary"],
      },
      agents: {
        type: "array",
        description:
          "People, organizations, or groups responsible for the primary work. Include only those clearly identifiable from the content.",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            type: {
              type: "string",
              enum: ["person", "organization", "group"],
            },
            role: {
              type: "string",
              description:
                "Their role on the primary work (e.g., Director, Author, Composer, Studio).",
            },
          },
          required: ["name", "type", "role"],
        },
      },
      related_works: {
        type: "array",
        description:
          "Other works that have a clear, named lineage relationship to the primary work (acknowledged influences, adaptations, etc.). Skip speculative connections.",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            year: { type: ["integer", "null"] },
            medium: { type: "string", enum: VALID_MEDIUMS },
            relationship: {
              type: "string",
              enum: [
                "influence",
                "adaptation",
                "homage",
                "remake",
                "sequel",
                "parody",
                "spiritual_successor",
                "movement",
                "stylistic",
              ],
            },
            rationale: {
              type: "string",
              description:
                "1 sentence explaining why this relationship is real, ideally referencing what the source said.",
            },
          },
          required: ["title", "medium", "relationship", "rationale"],
        },
      },
      confidence: {
        type: "string",
        enum: ["high", "medium", "low"],
        description:
          "How confident you are in the primary work + agents extraction.",
      },
      notes: {
        type: "string",
        description:
          "1-2 sentences for the curator: anything ambiguous, missing, or notable. Keep brief.",
      },
    },
    required: ["primary_work", "agents", "confidence"],
  },
} as const;

const SYSTEM_PROMPT = `You extract structured cultural-lineage entities from web content for a curator.

The curator is building a graph of works (films, books, games, music, art, etc.) and the agents (people, organizations, groups) who made them, plus the rich edges of influence between them.

Rules:
- Identify ONE primary work that the URL is most clearly about. If the page is a list, pick the first or most prominent.
- Identify creators of that primary work that are clearly named in the content.
- Optionally include related works ONLY if the source explicitly names them as influences/adaptations/etc. of the primary work. Don't guess.
- Be conservative. Mark confidence "low" if you're stretching.
- Use the exact title from the source where possible. Do not invent biographical or release data — leave year null if not stated.
- "movement" medium is for traditions like "French New Wave," not individual works.
- Summary should be original prose, not copied from the source.

Output via the extract_lineage_entities tool.`;

export class SmartAddError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = "SmartAddError";
  }
}

export async function smartAdd(url: string): Promise<SmartAddProposal> {
  if (!url || !/^https?:\/\//i.test(url)) {
    throw new SmartAddError("URL must start with http(s)://", "invalid_url");
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new SmartAddError(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local and restart the dev server.",
      "missing_api_key",
    );
  }

  let page;
  try {
    page = await extractFromUrl(url);
  } catch (e) {
    throw new SmartAddError(
      `Could not fetch the URL: ${(e as Error).message}`,
      "fetch_failed",
    );
  }

  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 1500,
    system: SYSTEM_PROMPT,
    tools: [TOOL_SCHEMA as any],
    tool_choice: { type: "tool", name: "extract_lineage_entities" },
    messages: [
      {
        role: "user",
        content: `Extract entities from this URL.\n\n${page.text}`,
      },
    ],
  });

  const toolUse = response.content.find((c: any) => c.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new SmartAddError(
      "The model did not return a structured extraction.",
      "no_tool_use",
    );
  }
  const input = (toolUse as any).input as any;

  return {
    primaryWork: {
      title: String(input.primary_work?.title ?? "").trim(),
      year:
        typeof input.primary_work?.year === "number"
          ? input.primary_work.year
          : null,
      medium: String(input.primary_work?.medium ?? "").trim(),
      summary: String(input.primary_work?.summary ?? "").trim(),
    },
    agents: Array.isArray(input.agents)
      ? input.agents.map((a: any) => ({
          name: String(a.name ?? "").trim(),
          type: ["person", "organization", "group"].includes(a.type)
            ? a.type
            : "person",
          role: String(a.role ?? "").trim() || "Creator",
        }))
      : [],
    relatedWorks: Array.isArray(input.related_works)
      ? input.related_works.map((w: any) => ({
          title: String(w.title ?? "").trim(),
          year: typeof w.year === "number" ? w.year : null,
          medium: VALID_MEDIUMS.includes(w.medium) ? w.medium : "film",
          relationship: w.relationship ?? "influence",
          rationale: String(w.rationale ?? "").trim(),
        }))
      : [],
    confidence: ["high", "medium", "low"].includes(input.confidence)
      ? input.confidence
      : "medium",
    notes: String(input.notes ?? "").trim(),
    source: {
      url: page.url,
      fetchedTitle: page.title,
      sourceType: page.source,
    },
  };
}
