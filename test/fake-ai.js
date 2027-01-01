// A stand-in for the AI programs, for testing what AI Hub does when they misbehave.
// Which answers it gives comes from the script file named in FAKE_AI_SCRIPT.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const [tool, ...args] = process.argv.slice(2);
if (args[0] === '--version') console.log('9.9.9');
else if (args[0] === '--help') console.log('--restricted --permission-prompts');
else if (args[0] === 'auth') console.log('{"loggedIn":true}');
else if (args[0] === 'login') console.log('Logged in');
else {
  const prompt = fs.readFileSync(0, 'utf8');
  const kind = [['manage', 'The boss talks to you'], ['report', 'The job is finished'], ['work', 'YOUR PIECE OF WORK'], ['check', 'CHECK THE WORK OF ANOTHER'], ['discuss', 'Your manager has split'], ['direct', 'wrote to you directly']].find(([, t]) => prompt.includes(t))?.[0] || 'other';
  const { reply } = await import(pathToFileURL(process.env.FAKE_AI_SCRIPT).href);
  const r = await reply({ tool, kind, prompt, args });
  const text = r.text ?? `\`\`\`json\n${JSON.stringify(r)}\n\`\`\``;
  const print = (o) => console.log(JSON.stringify(o));
  if (tool === 'claude') print(r.error ? { type: 'result', is_error: true, result: r.error } : { type: 'result', is_error: false, result: text, usage: { input_tokens: 5, output_tokens: 5 } });
  else if (r.error) print({ type: 'turn.failed', error: { message: r.error } });
  else { print({ type: 'item.completed', item: { type: 'agent_message', text } }); print({ type: 'turn.completed', usage: { input_tokens: 5, output_tokens: 5 } }); }
}
