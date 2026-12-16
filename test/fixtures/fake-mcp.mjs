#!/usr/bin/env node
// A fake MCP server over stdio for the tests (test/sources.test.js): it answers initialize, tools/list and one
// tool, `orders`, which returns its arguments' `limit` orders as structured content.
import readline from 'node:readline';
const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } });
  else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'orders', description: 'The latest orders' }] } });
  else if (m.method === 'tools/call' && m.params.name === 'orders') send({ jsonrpc: '2.0', id: m.id, result: { content: [], structuredContent: Array.from({ length: m.params.arguments.limit || 2 }, (_, i) => ({ id: i + 1, total: 10 * (i + 1) })) } });
  else if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: `no tool ${m.params?.name}` }] } });
});
