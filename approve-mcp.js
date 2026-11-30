// Claude が「これやっていい？」と聞いてきたときに、アプリに聞きに行く小さな MCP サーバー
// Claude Code の --permission-prompt-tool から使う。中身は JSON を1行ずつやりとりするだけ
const http = require('http')
const readline = require('readline')

const port = process.env.AI_TEAM_PORT
const token = process.env.AI_TEAM_TOKEN

function send(msg) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
}

// アプリに聞いて、答え（allow / deny）が来るまで待つ
function askApp(question) {
  return new Promise((done) => {
    const body = JSON.stringify(question)
    const req = http.request({
      host: '127.0.0.1', port, path: '/approve', method: 'POST',
      headers: { 'content-type': 'application/json', 'x-token': token, 'content-length': Buffer.byteLength(body) },
    }, (res) => {
      let text = ''
      res.on('data', (d) => (text += d))
      res.on('end', () => {
        try { done(JSON.parse(text)) } catch { done({ allow: false, message: 'アプリから答えをもらえなかったよ' }) }
      })
    })
    req.on('error', () => done({ allow: false, message: 'アプリにつながらなかったよ' }))
    req.end(body)
  })
}

const tool = {
  name: 'approve',
  description: 'AI Team アプリの人に、ツールを使ってよいか確認する',
  inputSchema: {
    type: 'object',
    properties: {
      tool_name: { type: 'string' },
      input: { type: 'object' },
      tool_use_id: { type: 'string' },
    },
    required: ['tool_name', 'input'],
  },
}

readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  let msg
  try { msg = JSON.parse(line) } catch { return }

  if (msg.method === 'initialize') {
    send({ id: msg.id, result: {
      protocolVersion: msg.params?.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'ai-team', version: '1.0.0' },
    } })
  } else if (msg.method === 'tools/list') {
    send({ id: msg.id, result: { tools: [tool] } })
  } else if (msg.method === 'tools/call') {
    const args = msg.params?.arguments || {}
    const answer = await askApp({ tool: args.tool_name, input: args.input || {} })
    const result = answer.allow
      ? { behavior: 'allow', updatedInput: args.input || {} }
      : { behavior: 'deny', message: answer.message || 'アプリで「拒否」されたよ' }
    send({ id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify(result) }] } })
  } else if (msg.id !== undefined) {
    // 知らない質問には「ない」と答える
    send({ id: msg.id, error: { code: -32601, message: 'unknown method' } })
  }
})
