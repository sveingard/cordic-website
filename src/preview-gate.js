/*
 * Password gate for the preview site (Cloudflare Pages "advanced mode" worker).
 * The build writes this to public/_worker.js when PREVIEW_PASSWORD is set,
 * filling in the two hashes below. The password itself is never stored.
 *
 * Visitors see a Cordic-styled password page. The right password sets a cookie
 * for 30 days, so they aren't asked again on that browser.
 */
const PASSWORD_SHA256 = '__PASSWORD_SHA256__';
const SESSION = '__SESSION_TOKEN__';
const COOKIE = 'cordic_preview';

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeNext(value) {
  const v = String(value || '/');
  return v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function noindex(res) {
  const r = new Response(res.body, res);
  r.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return r;
}

function loginPage(next, wrong) {
  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Cordic preview</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
@font-face{font-family:'Plus Jakarta Sans';font-weight:200 800;font-display:swap;src:url(/assets/fonts/plus-jakarta-sans-latin-wght-normal.woff2) format('woff2-variations')}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:#000;color:#fff;font-family:'Plus Jakarta Sans',sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;
  background-image:radial-gradient(closest-side,rgba(7,233,148,.28),rgba(7,233,148,0));background-repeat:no-repeat;background-size:1200px 800px;background-position:50% -420px}
main{width:100%;max-width:400px}
.logo{font-weight:800;font-size:21px;letter-spacing:.05em}
h1{margin:40px 0 0;font-size:clamp(40px,9vw,56px);line-height:.95;font-weight:800;letter-spacing:-.045em}
h1 span{color:#07E994}
p{margin:16px 0 0;font-size:17px;line-height:1.5;color:#BDBDBD}
form{margin-top:32px;display:flex;flex-direction:column;gap:12px}
label{font-size:14px;font-weight:600}
input{font:inherit;font-weight:500;height:52px;border-radius:12px;border:1px solid ${wrong ? '#FF6B6B' : '#333'};background:#141414;color:#fff;padding:0 16px;width:100%}
input:focus{outline:none;border-color:#07E994}
button{font:inherit;font-size:17px;font-weight:800;height:54px;border-radius:999px;border:0;cursor:pointer;background:#07E994;color:#000}
button:focus-visible{outline:2px solid #07E994;outline-offset:3px}
.err{margin:0;color:#FF8A8A;font-size:15px}
</style>
</head>
<body>
<main>
  <div class="logo"><img src="/assets/img/cordic-logo-white.png" alt="Cordic" width="116" height="20" style="display:block;height:20px;width:auto"></div>
  <h1>Private<br><span>preview.</span></h1>
  <p>Enter the password you were given to take a look.</p>
  <form method="post" action="/__unlock">
    <input type="hidden" name="next" value="${esc(next)}">
    <label for="pw">Password</label>
    <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus${wrong ? ' aria-describedby="err" aria-invalid="true"' : ''}>
    ${wrong ? '<p class="err" id="err" role="alert">That password isn’t right. Try again.</p>' : ''}
    <button type="submit">View the preview</button>
  </form>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/__unlock' && request.method === 'POST') {
      const form = await request.formData();
      const next = safeNext(form.get('next'));
      if ((await sha256(String(form.get('password') || ''))) === PASSWORD_SHA256) {
        return new Response(null, {
          status: 303,
          headers: {
            Location: next,
            'Set-Cookie': `${COOKIE}=${SESSION}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`,
            'Cache-Control': 'no-store',
          },
        });
      }
      return loginPage(next, true);
    }

    const cookies = (request.headers.get('Cookie') || '').split(/;\s*/);
    if (cookies.includes(`${COOKIE}=${SESSION}`)) return noindex(await env.ASSETS.fetch(request));

    // The password page itself needs the icon, logo and font.
    if (url.pathname === '/favicon.svg' || url.pathname === '/assets/img/cordic-logo-white.png' || url.pathname.startsWith('/assets/fonts/')) return env.ASSETS.fetch(request);

    return loginPage(url.pathname + url.search + url.hash, false);
  },
};
