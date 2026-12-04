/** Lists the Gemini models this API key can use: `npm run ai:models` */
import { gemini } from "../lib/gemini.js";

const rows: string[] = [];
for await (const m of await gemini().models.list({ config: { pageSize: 100 } })) {
  const actions = m.supportedActions ?? [];
  if (actions.includes("generateContent") || actions.includes("embedContent")) {
    rows.push(`${(m.name ?? "").replace("models/", "").padEnd(44)} ${actions.join(", ")}`);
  }
}
console.log(rows.sort().join("\n"));
