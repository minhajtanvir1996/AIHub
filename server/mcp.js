// AI Hub's own tools for the AIs (Model Context Protocol over local HTTP).
// Each run gets its own secret address that stops working when the run ends. Nothing here can answer a permission request.
import { randomBytes } from 'node:crypto';
import { askBoss } from './approvals.js';
import { BROWSER_TOOLS } from './browser.js';
import { checkTool } from './policy.js';
import { store } from './store.js';
import { VERSION } from './config.js';

const runs = new Map();

/** ctx: { runId, tools: [names], policy, who, signal, clock, hands, say, result } */
export function openMcp(ctx) {
  const token = randomBytes(24).toString('hex');
  runs.set(token, ctx);
  return { token, close: () => runs.delete(token) };
}

const schema = (props) => ({
  type: 'object',
  properties: Object.fromEntries(Object.entries(props).map(([k, t]) => [k, { type: t.replace('?', '') }])),
  required: Object.entries(props).filter(([, t]) => !t.endsWith('?')).map(([k]) => k),
});

const TOOLS = {
  permission: {
    description: 'Asks AI Hub whether a step is allowed.',
    inputSchema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } }, required: ['tool_name', 'input'] },
    async run(ctx, { tool_name, input }) {
      const group = store.get('group', ctx.who.groupId);
      const c = checkTool(tool_name, input, { ...ctx.policy, allowPrograms: group?.allowPrograms });
      const yes = JSON.stringify({ behavior: 'allow', updatedInput: input });
      if (c.decision === 'allow') return yes;
      if (c.decision === 'deny') {
        store.log(ctx.runId, 'lock', `${tool_name}: ${c.reason}`);
        return JSON.stringify({ behavior: 'deny', message: c.reason });
      }
      const a = await askBoss({ kind: tool_name === 'WebFetch' ? 'web' : 'command', title: c.reason, detail: input.command || input.url || JSON.stringify(input), canRemember: !!c.programs, data: { programs: c.programs }, ...ctx.who }, ctx.signal, ctx.clock);
      return a.ok ? yes : JSON.stringify({ behavior: 'deny', message: 'The boss said no. Find another way, or say in your answer that you are stuck and why.' });
    },
  },
  say_to_team: {
    description: 'Write one short message in the group chat. Only for something the others need to know now. At most 3 in one piece of work.',
    inputSchema: schema({ text: 'string' }),
    async run(ctx, { text }) {
      ctx.said = (ctx.said || 0) + 1;
      if (ctx.said > 3) return 'You have used your 3 messages. Put the rest in your final answer.';
      ctx.say(String(text).slice(0, 800));
      return 'Sent.';
    },
  },
  report_result: {
    description: 'Write down the result of testing ONE function of the site. Call it right after you tried that function. result: works, broken or not_tested. severity for broken: high, medium or low.',
    inputSchema: {
      type: 'object',
      properties: { feature: { type: 'string' }, result: { type: 'string', enum: ['works', 'broken', 'not_tested'] }, seen: { type: 'string', description: 'What you did and what happened, in one or two sentences.' }, severity: { type: 'string', enum: ['high', 'medium', 'low'] } },
      required: ['feature', 'result', 'seen'],
    },
    async run(ctx, a) { return ctx.result(a); },
  },
};
for (const [name, description, props, fn] of BROWSER_TOOLS) {
  TOOLS[name] = { description, inputSchema: schema(props), run: (ctx, a) => fn(ctx.hands, a) };
}

/** Used by the demo AI, which lives inside AI Hub and so needs no network. */
export const callTool = (ctx, name, args) => TOOLS[name].run(ctx, args);

async function answer(ctx, m) {
  const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result });
  if (m.method === 'initialize') return ok({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'aihub', version: VERSION } });
  if (m.method === 'ping') return ok({});
  if (m.method === 'tools/list') return ok({ tools: ctx.tools.map((n) => ({ name: n, description: TOOLS[n].description, inputSchema: TOOLS[n].inputSchema })) });
  if (m.method === 'tools/call') {
    const name = m.params?.name;
    if (!ctx.tools.includes(name)) return ok({ isError: true, content: [{ type: 'text', text: 'You do not have this tool.' }] });
    try {
      return ok({ content: [{ type: 'text', text: String(await TOOLS[name].run(ctx, m.params.arguments || {})) }] });
    } catch (e) {
      return ok({ isError: true, content: [{ type: 'text', text: String(e.message || e) }] });
    }
  }
  return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Unknown method' } };
}

/** Handles POST /mcp/<token>. */
export async function handleMcp(req, res, token, body) {
  const ctx = runs.get(token);
  if (!ctx) { res.writeHead(404).end(); return; }
  if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end(); return; }
  let msg;
  try { msg = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
  const list = (Array.isArray(msg) ? msg : [msg]).filter((m) => m.id !== undefined && m.method);
  if (!list.length) { res.writeHead(202).end(); return; }
  // An answer may wait for the boss for hours, so the line is kept open with small signs of life.
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  const beat = setInterval(() => res.write(': waiting\n\n'), 15000);
  res.write(': ok\n\n');
  try {
    for (const m of list) res.write(`event: message\ndata: ${JSON.stringify(await answer(ctx, m))}\n\n`);
  } finally { clearInterval(beat); res.end(); }
}
