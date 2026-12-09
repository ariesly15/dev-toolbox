import type { UrlParam, UrlParts, ParseResult, ValueType, UrlJsonRepresentation, URLTreeNode } from "@/interface";
function decodeForm(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
}

function decodeRaw(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function encodeForm(s: string): string {
  return encodeURIComponent(s).replace(/%20/g, "+");
}

function parseParams(search: string): UrlParam[] {
  const q = search.startsWith("?") ? search.slice(1) : search;
  if (!q) return [];
  return q
    .split("&")
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf("=");
      const rawKey = eq === -1 ? pair : pair.slice(0, eq);
      const rawVal = eq === -1 ? "" : pair.slice(eq + 1);
      return {
        key: decodeForm(rawKey),
        value: decodeForm(rawVal),
        enabled: true,
      };
    });
}

export function encodeParams(params: UrlParam[]): string {
  return params
    .filter((p) => p && p.enabled !== false && p.key !== "")
    .map((p) => {
      const val = p.value ?? "";
      const compressed = compressJson(val);
      return `${encodeForm(p.key)}=${encodeForm(compressed ?? val)}`;
    })
    .join("&");
}

/** 默认允许解析的协议（不含冒号） */
export const DEFAULT_PROTOCOLS: readonly string[] = ["http", "https"];

/** 协议名格式：字母开头，可含数字、+、-、. */
const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/;

/** 协议 + 可选 authority + path + query + hash 的完整切分 */
const URL_TEXT_RE =
  /^([a-zA-Z][a-zA-Z0-9+.\-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/;

/** 归一化协议列表：去空白/冒号/斜杠、转小写、去重并剔除非法协议名 */
export function normalizeProtocols(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const scheme = String(raw || "")
      .trim()
      .replace(/\/\/$/, "")
      .replace(/:$/, "")
      .toLowerCase();
    if (!/^[a-z][a-z0-9+.\-]*$/.test(scheme)) continue;
    if (!out.includes(scheme)) out.push(scheme);
  }
  return out;
}

/** 提取文本开头的协议名（小写），无协议返回 null */
export function extractScheme(text: string): string | null {
  const m = SCHEME_RE.exec((text || "").trim());
  return m ? m[1].toLowerCase() : null;
}

/** 协议存在但不在允许列表中时返回该协议，否则返回 null */
export function getUnsupportedScheme(
  text: string,
  protocols: readonly string[] = DEFAULT_PROTOCOLS,
): string | null {
  const scheme = extractScheme(text);
  if (!scheme) return null;
  return normalizeProtocols(protocols).includes(scheme) ? null : scheme;
}

function splitAuthority(authority: string): {
  username: string;
  password: string;
  hostname: string;
  port: string;
} {
  let rest = authority;
  let username = "";
  let password = "";
  const at = rest.lastIndexOf("@");
  if (at >= 0) {
    const userinfo = rest.slice(0, at);
    rest = rest.slice(at + 1);
    const colon = userinfo.indexOf(":");
    username = colon === -1 ? userinfo : userinfo.slice(0, colon);
    password = colon === -1 ? "" : userinfo.slice(colon + 1);
  }

  let hostname = rest;
  let port = "";
  // IPv6 形式 host（如 [::1]:8080）
  const bracket = rest.lastIndexOf("]");
  if (rest.startsWith("[") && bracket > 0) {
    hostname = rest.slice(0, bracket + 1);
    const tail = rest.slice(bracket + 1);
    if (tail.startsWith(":")) port = tail.slice(1);
  } else {
    const colon = rest.lastIndexOf(":");
    if (colon > 0 && /^\d*$/.test(rest.slice(colon + 1))) {
      hostname = rest.slice(0, colon);
      port = rest.slice(colon + 1);
    }
  }

  return { username: decodeRaw(username), password: decodeRaw(password), hostname, port };
}

/** 手动解析（自定义 scheme 的 host/port 切分比 URL 更准确） */
function parseSchemeText(text: string): UrlParts | null {
  const m = URL_TEXT_RE.exec(text);
  if (!m) return null;
  const [, rawScheme, authority, path = "", query, hash] = m;

  const auth =
    authority === undefined
      ? { username: "", password: "", hostname: "", port: "" }
      : splitAuthority(authority);
  const pathname = decodeRaw(path);

  // 无 host 也无 path（如仅输入 "myapp:"）视为无效
  if (!auth.hostname && !pathname) return null;

  return {
    protocol: rawScheme.toLowerCase(),
    username: auth.username,
    password: auth.password,
    hostname: auth.hostname,
    port: auth.port,
    pathname,
    hash: decodeRaw(hash || ""),
    params: parseParams(query ? "?" + query : ""),
  };
}

export function parseUrl(
  text: string,
  protocols: readonly string[] = DEFAULT_PROTOCOLS,
): ParseResult {
  const trimmed = (text || "").trim();
  if (!trimmed) return { status: "empty", parts: null };

  const scheme = extractScheme(trimmed);
  if (!scheme) return { status: "invalid", parts: null };
  if (!normalizeProtocols(protocols).includes(scheme)) {
    return { status: "invalid", parts: null, scheme };
  }

  // http/https 交给 URL 解析（host 归一化、IPv6 等行为更标准）
  if (scheme === "http" || scheme === "https") {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return { status: "invalid", parts: null };
    }
    return {
      status: "ok",
      parts: {
        protocol: url.protocol.replace(/:$/, ""),
        username: decodeRaw(url.username),
        password: decodeRaw(url.password),
        hostname: url.hostname,
        port: url.port,
        pathname: decodeRaw(url.pathname),
        hash: decodeRaw(url.hash.replace(/^#/, "")),
        params: parseParams(url.search),
      },
    };
  }

  const parts = parseSchemeText(trimmed);
  return parts ? { status: "ok", parts } : { status: "invalid", parts: null };
}

export function buildUrl(parts: UrlParts): string | null {
  const scheme = (parts.protocol || "").trim().replace(/:$/, "");
  if (!scheme) return null;
  const hostname = (parts.hostname || "").trim();
  const username = parts.username || "";
  const password = parts.password || "";
  const port = (parts.port || "").trim();
  const pathname = (parts.pathname || "").trim();
  const hash = (parts.hash || "").replace(/^#/, "");
  const search = encodeParams(parts.params || []);

  let out: string;
  if (hostname || username) {
    let auth = "";
    if (username) auth += encodeURIComponent(username);
    if (password) auth += ":" + encodeURIComponent(password);
    if (auth) auth += "@";
    out = `${scheme}://${auth}${hostname}`;
    if (port) out += `:${port}`;
    if (pathname) out += pathname.startsWith("/") ? pathname : "/" + pathname;
  } else {
    out = `${scheme}:${pathname}`;
  }
  if (search) out += "?" + search;
  if (hash) out += "#" + hash;
  return out;
}

export function detectValueType(
  value: string,
  protocols: readonly string[] = DEFAULT_PROTOCOLS,
): ValueType {
  const t = (value || "").trim();
  if (!t) return "plain";

  const maybeObject = t.startsWith("{") && t.endsWith("}");
  const maybeArray = t.startsWith("[") && t.endsWith("]");
  if (maybeObject || maybeArray) {
    try {
      JSON.parse(t);
      return "json";
    } catch {
      /* fallthrough */
    }
  }
  if (getUnsupportedScheme(t, protocols) === null && extractScheme(t)) {
    if (parseUrl(t, protocols).status === "ok") return "url";
  }
  return "plain";
}

export function prettyJson(value: string): string | null {
  try {
    return JSON.stringify(JSON.parse(value.trim()), null, 2);
  } catch {
    return null;
  }
}

export function compressJson(value: string): string | null {
  try {
    return JSON.stringify(JSON.parse(value.trim()));
  } catch {
    return null;
  }
}

export function toJsonRepresentation(parts: UrlParts): UrlJsonRepresentation {
  const params: Record<string, string | string[]> = {};
  for (const { key, value, enabled } of parts.params) {
    if (enabled === false) continue;
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      const prev = params[key];
      params[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else {
      params[key] = value;
    }
  }
  const search = encodeParams(parts.params);
  return {
    href: buildUrl(parts),
    protocol: parts.protocol,
    username: parts.username,
    password: parts.password,
    hostname: parts.hostname,
    port: parts.port,
    pathname: parts.pathname,
    search: search ? "?" + search : "",
    hash: parts.hash ? "#" + parts.hash : "",
    params,
  };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

// ──── URL 嵌套树 ────

const MAX_DEPTH = 10;

export function buildUrlTree(
  url: string,
  depth = 0,
  protocols: readonly string[] = DEFAULT_PROTOCOLS,
): URLTreeNode | null {
  if (depth > MAX_DEPTH) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const result = parseUrl(trimmed, protocols);
  if (result.status !== "ok" || !result.parts) return null;
  const { hostname, port, pathname, params } = result.parts;

  const host = hostname + (port ? `:${port}` : "");
  const label = host + (pathname !== "/" ? pathname : "") || trimmed;
  const node: URLTreeNode = { url: trimmed, label, children: [] };

  for (const { key, value, enabled } of params) {
    if (enabled === false) continue;
    if (detectValueType(value, protocols) === "url") {
      const child = buildUrlTree(value, depth + 1, protocols);
      if (child) node.children.push({ paramName: key, node: child });
    }
  }

  return node;
}

export type { UrlParam, UrlParts, PartName, ParseStatus, ParseResult, ValueType, UrlJsonRepresentation, URLTreeNode } from "@/interface";
