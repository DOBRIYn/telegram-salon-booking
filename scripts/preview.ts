// Opens the app in a normal browser with a signed test user. Local only, nothing is sent to Telegram.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { api } from "../src/api.ts";
import { sign } from "../src/auth.ts";
import { Store } from "../src/store.ts";
import { localDb } from "./d1.ts";

const token = "1:preview";
const store = new Store(localDb());
const types: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", jpg: "image/jpeg", woff2: "font/woff2" };
const port = Number(process.env.PORT ?? 8788);

createServer(async (req, res) => {
  const url = new URL(req.url!, `http://localhost:${port}`);
  if (url.pathname.startsWith("/api/")) {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const r = await api(new Request(url, { method: req.method, headers: { "x-init-data": String(req.headers["x-init-data"] ?? "") }, body: req.method === "POST" ? Buffer.concat(chunks) : undefined }),
      { store, token, contactUrl: "https://t.me/DOBRIKn", now: Date.now(), notify: async () => true });
    res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
    return;
  }
  const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  if (!/^(fonts\/)?[\w-]+\.\w+$/.test(name)) return void res.writeHead(404).end();
  const file = await readFile(new URL(`../public/${name}`, import.meta.url)).catch(() => null);
  if (!file) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[name.split(".").pop()!] ?? "application/octet-stream" }).end(file);
}).listen(port, "127.0.0.1", async () => {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 42, first_name: "Test", language_code: process.env.APP_LANG ?? "ru" }) });
  p.set("hash", await sign(p, token));
  console.log(`http://localhost:${port}/#tgWebAppData=${encodeURIComponent(p.toString())}&tgWebAppVersion=9.0&tgWebAppPlatform=ios`);
});
