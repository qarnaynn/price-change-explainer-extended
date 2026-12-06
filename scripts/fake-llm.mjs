import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 4010);
const mode = process.env.MODE ?? "good";

function payloadFrom(text) {
  const start = text.indexOf("{");
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return { changed_items: [] };
  }
}

function good(payload) {
  const items = (payload.changed_items ?? []).map((i) => {
    const usable = (i.submissions ?? []).filter((s) => !s.flagged);
    return {
      matnr: i.matnr,
      explanation: usable.length ? `Supplier gave this reason: "${usable[0].reason}"` : "No reason recorded.",
      evidence: usable.slice(0, 1).map((s) => s.id),
    };
  });
  return { summary: `${items.length} item(s) changed. Reasons are quoted from the suppliers.`, items, cautions: [] };
}

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (mode === "error") {
      res.writeHead(500).end("{}");
      return;
    }
    const send = (content) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 900, completion_tokens: 200 } }));
    };
    if (mode === "slow") {
      setTimeout(() => send({ summary: "late", items: [], cautions: [] }), 60000);
      return;
    }
    const body = JSON.parse(raw);
    const user = body.messages.find((m) => m.role === "user").content;
    const answer = good(payloadFrom(user));
    if (mode === "invented") answer.summary = "The cost went up by 77.77 MYR because of a new tariff.";
    if (mode === "badcite" && answer.items[0]) answer.items[0].evidence = ["S9999"];
    send(answer);
  });
}).listen(port, "127.0.0.1", () => console.log(`fake llm ${mode} on ${port}`));
