// ARCA Connect — config parser (no DOM, no network, no logging)
const NAMES = { vless: 'VLESS', vmess: 'VMess', trojan: 'Trojan', ss: 'Shadowsocks', socks: 'SOCKS5', socks5: 'SOCKS5', hysteria2: 'Hysteria2', hy2: 'Hysteria2' };

export class ParseError extends Error {}
const fail = (m) => { throw new ParseError(m); };

export function b64decode(s) {
  const t = String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!t || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) fail('رشته Base64 نامعتبر است');
  try {
    const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch { return fail('رشته Base64 نامعتبر است'); }
}
const b64encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function checkHostPort(host, port) {
  const h = String(host || '').replace(/^\[|\]$/g, '');
  if (!h || /[\s/@?#]/.test(h)) fail('آدرس سرور نامعتبر است');
  const p = String(port);
  if (!/^\d{1,5}$/.test(p) || +p < 1 || +p > 65535) fail('پورت نامعتبر است');
  return { server: h, port: +p };
}
function splitHostPort(s) {
  const m = s.match(/^(\[[^\]]+\]|[^:]+):(\d+)\/?$/);
  if (!m) fail('آدرس یا پورت پیدا نشد');
  return checkHostPort(m[1], m[2]);
}
// scheme://userinfo@host:port?query#name
function splitUri(link) {
  const body = link.slice(link.indexOf('://') + 3);
  const hash = body.indexOf('#');
  const name = hash >= 0 ? safeDecode(body.slice(hash + 1)) : '';
  let rest = hash >= 0 ? body.slice(0, hash) : body;
  const q = rest.indexOf('?');
  const params = new URLSearchParams(q >= 0 ? rest.slice(q + 1) : '');
  if (q >= 0) rest = rest.slice(0, q);
  const at = rest.lastIndexOf('@');
  return { name, params, user: at >= 0 ? rest.slice(0, at) : '', hostport: at >= 0 ? rest.slice(at + 1) : rest };
}

export function parseConfig(input) {
  const raw = String(input || '').trim();
  const m = raw.match(/^([a-z0-9]+):\/\/(.+)$/i);
  if (!m || /\s/.test(raw.split('#')[0])) fail('این متن یک لینک کانفیگ معتبر نیست');
  const scheme = m[1].toLowerCase();
  if (!Object.hasOwn(NAMES, scheme)) fail('این پروتکل پشتیبانی نمی‌شود');
  const out = { raw, scheme, protocol: NAMES[scheme], name: '', encryption: '', network: '', tls: '', sni: '' };

  if (scheme === 'vmess') {
    let j;
    try { j = JSON.parse(b64decode(m[2].split('#')[0])); } catch { fail('محتوای VMess خوانده نشد'); }
    if (!j || !j.id) fail('شناسه (UUID) در VMess وجود ندارد');
    Object.assign(out, checkHostPort(j.add, j.port), {
      name: String(j.ps || ''), encryption: String(j.scy || 'auto'), network: String(j.net || 'tcp'),
      tls: String(j.tls || ''), sni: String(j.sni || ''),
    });
    out.key = 'vmess:' + JSON.stringify(Object.keys(j).filter((k) => k !== 'ps').sort().map((k) => [k, String(j[k])]));
    return out;
  }

  const u = splitUri(raw);
  if (scheme === 'ss') {
    let { user, hostport } = u;
    if (!user) { // legacy: ss://base64(method:pass@host:port)
      const d = b64decode(hostport.replace(/\/$/, ''));
      const at = d.lastIndexOf('@');
      if (at < 0) fail('ساختار Shadowsocks نامعتبر است');
      user = d.slice(0, at); hostport = d.slice(at + 1);
    } else {
      user = safeDecode(user);
      if (!user.includes(':')) user = b64decode(user);
    }
    const i = user.indexOf(':');
    if (i < 1 || i === user.length - 1) fail('رمزنگاری یا رمز Shadowsocks ناقص است');
    Object.assign(out, splitHostPort(hostport), { encryption: user.slice(0, i), network: 'tcp' });
  } else {
    if (['vless', 'trojan', 'hysteria2', 'hy2'].includes(scheme) && !u.user) fail('اطلاعات احراز هویت وجود ندارد');
    Object.assign(out, splitHostPort(u.hostport), {
      encryption: u.params.get('encryption') || '',
      network: u.params.get('type') || (scheme.startsWith('hy') ? 'udp' : 'tcp'),
      tls: u.params.get('security') || (scheme === 'trojan' || scheme.startsWith('hy') ? 'tls' : ''),
      sni: u.params.get('sni') || '',
    });
  }
  out.name = u.name;
  out.key = raw.split('#')[0];
  return out;
}

// Returns the link carrying a user-chosen name, so copies/imports show it.
export function withName(raw, name) {
  if (/^vmess:\/\//i.test(raw)) {
    const j = JSON.parse(b64decode(raw.slice(8).split('#')[0]));
    j.ps = name;
    return 'vmess://' + b64encode(JSON.stringify(j));
  }
  return raw.split('#')[0] + '#' + encodeURIComponent(name);
}

// Many links, or a base64-encoded subscription body.
export function parseMany(text) {
  let body = String(text || '').trim();
  if (body && !body.includes('://')) { try { body = b64decode(body); } catch { /* not base64 */ } }
  const ok = [], bad = [];
  for (const line of body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith('//') || line.startsWith('#')) continue;
    try { ok.push(parseConfig(line)); } catch (e) { bad.push(e instanceof ParseError ? e.message : 'خطا در پردازش'); }
  }
  return { ok, bad };
}
