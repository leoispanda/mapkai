// Browser view of /mcp. The example uses the same public endpoint as an AI client.
export function connectionPage(request) {
  const choice = new URL(request.url).searchParams.get('lang');
  const zh = choice === 'zh' || (choice !== 'en' && /^zh\b/i.test(request.headers.get('Accept-Language') || ''));
  const lang = zh ? 'zh' : 'en';
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const html = `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${zh ? '把 MapKAI 接入你的 AI 助手' : 'Connect MapKAI to your AI assistant'} · MCP</title>
<link rel="icon" href="/favicon.ico">
<style nonce="${nonce}">
*{box-sizing:border-box}
body{margin:0;color:#0f172a;background:#fffdf8;font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif}
a{color:#1d4ed8;text-underline-offset:4px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid #2563eb;outline-offset:4px}
header,nav,.address,footer,.links{display:flex;align-items:center;gap:16px}
header{background:#fff;border-bottom:1px solid #e2e7ed;padding:14px clamp(20px,5vw,64px);justify-content:space-between}
header img{display:block;width:clamp(110px,22vw,140px)}
nav a{font-size:14px;line-height:44px;text-decoration:none;color:#475569}
nav a[aria-current]{color:#1d4ed8;font-weight:650;text-decoration:underline}
main,footer{max-width:760px;margin:auto;padding-inline:22px}
main{padding-block:clamp(32px,6vw,72px) 40px}
h1,h2,h3{line-height:1.2;letter-spacing:-.025em;margin:0;text-wrap:balance;font-weight:650}
h1{font-size:clamp(32px,4.2vw,48px)}
h2{font-size:clamp(23px,3vw,30px)}
p{margin:12px 0}
.lead{font-size:18px;color:#475569;max-width:62ch}
.address{padding:7px;gap:6px;border:1px solid #cbd5e1;border-radius:12px;margin:26px 0 0;background:white;box-shadow:0 6px 20px #0f172a08}
input{min-width:0;flex:1;padding:8px 12px;border:0;color:#0f172a;background:transparent;font:16px/1.5 ui-monospace,monospace}
button{font:inherit;font-weight:600;min-height:44px;padding:8px 18px;border:1px solid #2563eb;border-radius:8px;background:#2563eb;color:#fff;cursor:pointer}
button:hover{background:#1d4ed8}
button:disabled{opacity:.7;cursor:progress}
ol{padding-left:22px;margin:22px 0 0;color:#334155}
li{padding-left:5px;margin:7px 0}
li::marker{font-weight:650;color:#1d4ed8}
section{border-top:1px solid #d6dce5;margin-top:36px;padding-top:30px}
section button{background:#fff;color:#1d4ed8;border-color:#acc3f7;margin-top:6px}
section button:hover{background:#eff6ff}
.reader{font:19px/1.8 Georgia,"Songti SC",serif}
.reader p{margin:1em 0}
.question{border-left:3px solid #2563eb;padding-left:16px;font-weight:600;margin:22px 0 12px}
h3{margin:30px 0 10px;font-size:22px}
.links{margin-top:24px;flex-wrap:wrap}
footer{color:#475569;font-size:14px;padding-bottom:32px;justify-content:space-between;flex-wrap:wrap}
footer a{color:inherit}
[role=alert]{color:#9f2d1f}
@media(max-width:520px){.address{flex-direction:column;align-items:stretch}input{font-size:16px;padding:8px 2px;text-align:center}.lead{font-size:16px}nav{gap:12px}}
</style>
</head>
<body>
<header>
<a href="/?lang=${lang}"><img src="/mapkai-logo-transparent.png" alt="MapKAI"></a>
<nav aria-label="${zh ? '选择语言' : 'Language'}">
<a href="?lang=en" lang="en"${zh ? '' : ' aria-current="page"'}>English</a>
<a href="?lang=zh" lang="zh"${zh ? ' aria-current="page"' : ''}>中文</a>
</nav>
</header>
<main>
<h1>${zh ? '把 MapKAI 接入你的 AI 助手' : 'Connect MapKAI to your AI assistant'}</h1>
<p class="lead">${zh ? '让 AI 从 80 个学科中找到一个故事，陪你猜结局、听一首歌，再用一道生活题试试自己。' : 'Ask for a story from 80 subjects. Predict the ending, listen to a song and try the idea in a new situation.'}</p>
<div class="address">
<input id="url" aria-label="${zh ? 'MCP 服务器地址' : 'MCP server URL'}" readonly value="https://www.mapkai.com/mcp">
<button id="copy" aria-live="polite">${zh ? '复制网址' : 'Copy URL'}</button>
</div>
<div id="copyNote" role="status"></div>
<ol>
<li>${zh ? '在 Claude 的「连接器」中添加自定义网页连接器。其他助手需支持远程 MCP。' : 'In Claude, open Connectors and add a custom web connector. In other assistants, check for remote MCP support.'}</li>
<li>${zh ? '名称填 MapKAI，粘贴上方网址，选择「无需登录」并连接。' : 'Name it MapKAI, paste the URL above, select “No sign-in” and connect.'}</li>
<li>${zh ? '试着问「用 MapKAI 讲一个关于风险分散的故事，让我先猜结局。」' : 'Try asking “Use MapKAI to tell me a story about diversification. Let me guess the ending.”'}</li>
</ol>
<section aria-labelledby="title">
<h2 id="title" tabindex="-1">${zh ? '两份工作，能保住一天的收入吗？' : 'Can two jobs guarantee a day’s pay?'}</h2>
<p id="intro">${zh ? '不用连接 AI，在这里就能试读《海边的两件背心》。' : 'Try Two Vests by the Sea here before connecting your assistant.'}</p>
<article id="story"></article>
<div role="alert" id="error"></div>
<button id="read" aria-controls="story">${zh ? '读故事开头' : 'Read the opening'}</button>
<noscript>${zh ? '请启用 JavaScript 试读。' : 'Enable JavaScript to try the story.'}</noscript>
</section>
</main>
<footer><span>${zh ? '仅访问公开内容 · 不保存学习进度' : 'Read-only access to public content · Progress is not saved'}</span><a href="/privacy?lang=${lang}">${zh ? '隐私' : 'Privacy'}</a></footer>
<script nonce="${nonce}">${client}</script>
</body>
</html>`;
  return new Response(request.method === 'HEAD' ? null : html, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  } });
}

const client = String.raw`
const $ = id => document.getElementById(id);
const zh = document.documentElement.lang === 'zh-CN';
const lang = zh ? 'zh' : 'en';
let resetCopy;
$('copy').onclick = async () => {
  clearTimeout(resetCopy);
  $('copyNote').textContent = '';
  try {
    await navigator.clipboard.writeText($('url').value);
    $('copy').textContent = zh ? '已复制' : 'Copied';
    resetCopy = setTimeout(() => $('copy').textContent = zh ? '复制网址' : 'Copy URL', 2000);
  } catch {
    $('url').select();
    $('copyNote').textContent = zh ? '已选中网址，请手动复制。' : 'URL selected. Copy it manually.';
  }
};

const protocolVersion = '2025-11-25';
let seq = 0;
async function rpc(method, params = {}) {
  const id = method === 'notifications/initialized' ? undefined : ++seq;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  if (method !== 'initialize') headers['MCP-Protocol-Version'] = protocolVersion;
  const response = await fetch('/mcp', {
    method:'POST', headers, credentials:'omit', signal:AbortSignal.timeout(15000),
    body:JSON.stringify({ jsonrpc:'2.0', id, method, params }),
  });
  if (!response.ok) throw new Error(String(response.status));
  if (id === undefined && response.status === 202) return;
  const message = await response.json();
  if (message.id !== id || !message.result || message.result.isError) throw new Error();
  return message.result;
}
async function call(name, args) {
  return (await rpc('tools/call', { name, arguments:{ ...args, lang } })).structuredContent;
}
function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
function link(text, href) {
  const url = new URL(href);
  if (url.origin !== 'https://www.mapkai.com' || url.username || url.password) throw new Error();
  const node = element('a', text);
  node.href = url.href;
  return node;
}
function paragraphs(data) {
  const body = element('div', '', 'reader');
  body.append(...data.paragraphs.map(p => element('p', p)));
  return body;
}
function focusStart(node) {
  node.tabIndex = -1;
  node.focus({ preventScroll:true });
  node.scrollIntoView({ block:'start' });
}
let storyId;
async function start() {
  const server = await rpc('initialize', { protocolVersion, capabilities:{}, clientInfo:{ name:'MapKAI-Web', version:'1.0' } });
  if (server.protocolVersion !== protocolVersion) throw new Error();
  await rpc('notifications/initialized');
  const { tools } = await rpc('tools/list');
  if (!['search_knowledge','get_story','get_concept','get_music','get_question'].every(n => tools.some(t => t.name === n))) throw new Error();
  const { results } = await call('search_knowledge', { query:zh ? '风险分散' : 'diversification' });
  const { id } = results.find(item => item.id === '0412-diversification');
  const opening = await call('get_story', { id, part:'opening' });
  $('story').replaceChildren(paragraphs(opening), element('p', zh ? '猜猜电话那头会说什么？' : 'What do you think the caller will say?', 'question'));
  $('intro').hidden = true;
  $('title').textContent = opening.title;
  $('read').textContent = zh ? '揭晓结局' : 'Read the ending';
  storyId = id;
  focusStart($('title'));
}
async function finish() {
  const args = { id:storyId };
  const ending = await call('get_story', { ...args, part:'ending' });
  const concept = await call('get_concept', args);
  const { songs } = await call('get_music', args);
  const { question } = await call('get_question', args);
  const body = paragraphs(ending);
  const links = element('div', '', 'links');
  if (songs.length) links.append(link((zh ? '听主题曲 · ' : 'Listen to ') + songs[0].title, songs[0].url));
  links.append(link(zh ? '阅读完整故事和参考资料' : 'Full story and references', ending.url));
  $('story').append(body, element('h3', concept.concept), element('p', concept.explanation), element('p', question, 'question'), links);
  $('read').hidden = true;
  focusStart(body);
}
$('read').onclick = async () => {
  const button = $('read');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = zh ? '正在读取…' : 'Loading…';
  $('error').textContent = '';
  try {
    await (storyId ? finish() : start());
  } catch (error) {
    button.textContent = label;
    $('error').textContent = error.message === '429'
      ? (zh ? '请求过于频繁，请稍后重试。' : 'Too many requests. Please try again later.')
      : (zh ? '暂时无法读取故事，请重试。' : 'Could not load the story. Please try again.');
  } finally { button.disabled = false; }
};
`;
