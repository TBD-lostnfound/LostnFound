import {reserveAgentAI,finishAgentAI} from "./ai-meter.js";
import type { Msg } from "./mock.js";
import { buildSystemPrompt } from "./prompt.js";
import { cleanSearchArgs, search_items, get_item } from "./tools.js";
import {
  FACT_SCHEMA,
  SAY,
  extractionInput,
  mockFacts,
  validateFacts,
  type Facts,
} from "./scope.js";
export function getSystemPrompt(now: Date = new Date()) {
  return buildSystemPrompt(now);
}
export interface ToolCallRecord {
  name: string;
  arguments: unknown;
  result: unknown;
}
async function factsFromModel(history: Msg[]): Promise<Facts> {
  if (process.env.MOCK_MODE !== "false") return mockFacts(history);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || key === "your-key-here")
    throw new Error("OPENROUTER_API_KEY is not configured.");
  const model = process.env.OPENROUTER_MODEL;
  if (!model) throw new Error("OPENROUTER_MODEL is not configured.");
  const ticket=await reserveAgentAI();
  let response:Response;
  try { response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      signal: AbortSignal.timeout(45000),
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: getSystemPrompt() },
          {
            role: "user",
            content: JSON.stringify({ conversation: extractionInput(history) }),
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "lost_item_facts",
            strict: true,
            schema: FACT_SCHEMA,
          },
        },
        provider: { require_parameters: true },
        reasoning: { effort: "low" },
        max_tokens: 1500,
        usage:{include:true},
      }),
    },
  );
  }catch(error){await finishAgentAI(ticket,null,true);throw error;}
  if (!response.ok) {
    await finishAgentAI(ticket,null,true);
    throw new Error(
      `Lost-item extraction service returned HTTP ${response.status}`,
    );
  }
  const data = await response.json();
  await finishAgentAI(ticket,typeof data.usage?.cost==="number"?data.usage.cost:null);
  try {
    const facts = validateFacts(
      JSON.parse(data.choices?.[0]?.message?.content),
      history,
    );
    if (facts) return facts;
  } catch {}
  // Even a compromised/malformed provider response cannot become a visible assistant answer.
  console.warn("Invalid lost-item facts; using bounded fallback.");
  return mockFacts(history);
}
export async function runTurn(history: Msg[]) {
  const input = extractionInput(history);
  const latest = input.filter((x) => x.kind === "user").at(-1)?.text ?? "";
  const toolCalls: ToolCallRecord[] = [];
  const finish = (reply: string) => ({
    reply,
    toolCalls,
    newMessages: [{ role: "assistant" as const, content: reply }],
  });
  if (!latest) return finish(SAY.what);
  const facts = await factsFromModel(history);
  const prefix = facts.has_unrelated_request
    ? "I can help with the lost item. "
    : "";
  const nextQuestion = !facts.item_type
    ? SAY.what
    : facts.location_status === "unspecified"
      ? SAY.where
      : facts.time_status === "unspecified"
        ? SAY.when
        : SAY.narrow;
  if (facts.intent === "greeting") return finish(nextQuestion);
  if (facts.intent === "found_item") return finish(SAY.found);
  if (facts.intent === "thanks") return finish(SAY.thanks);
  if (facts.intent === "app_help") return finish(SAY.help);
  if (facts.intent === "off_topic")
    return finish(`${SAY.redirect} ${nextQuestion}`);
  if (
    !facts.item_type ||
    facts.location_status === "unspecified" ||
    facts.time_status === "unspecified"
  )
    return finish(prefix + nextQuestion);
  const args = cleanSearchArgs({
    item_type: facts.item_type,
    colors: facts.colors,
    brand: facts.brand,
    keywords: facts.keywords.join(" "),
    ...(!facts.broad_search_confirmed && facts.area
      ? { area: facts.area }
      : {}),
    ...(facts.lost_after ? { lost_after: facts.lost_after } : {}),
  });
  const result = await search_items(args);
  toolCalls.push({ name: "search_items", arguments: args, result });
  const results = result.results ?? [];
  if (!results.length)
    return finish(
      prefix + (result.broader_search_available ? SAY.broader : SAY.none),
    );
  const askedNarrow = input.some(
    (x) => x.kind === "previous_question" && x.text === SAY.narrow,
  );
  if (
    results.length > 1 &&
    !facts.keywords.length &&
    !askedNarrow &&
    input.filter((x) => x.kind === "user").length < 4
  )
    return finish(prefix + SAY.narrow);
  // IDs come exclusively from this validated search, never from user/model-supplied tool calls.
  for (const candidate of results.slice(0, 3)) {
    const item = await get_item({ id: candidate.id });
    if (item.item)
      toolCalls.push({
        name: "get_item",
        arguments: { id: candidate.id },
        result: item,
      });
  }
  const shown = toolCalls.filter((x) => x.name === "get_item").length;
  return finish(
    prefix + (shown === 1 ? SAY.one : shown > 1 ? SAY.several : SAY.none),
  );
}
