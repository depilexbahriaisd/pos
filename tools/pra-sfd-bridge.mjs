#!/usr/bin/env node
/**
 * PRA SFD bridge — optional helper for the reception PC (LOCAL_SFD_BRIDGE mode).
 *
 * The POS runs in the browser from an https:// address. If the browser cannot
 * call the PRA Software Fiscal Device directly (the receipt page shows
 * "Local SFD unreachable … Failed to fetch" although the SFD is running), run
 * this bridge on the same PC. It accepts the browser's request, adds the
 * cross-origin (CORS) headers browsers require, and passes the invoice to the SFD.
 *
 * Needs Node.js 18 or newer. No other installation.
 *
 *   node pra-sfd-bridge.mjs --origin https://YOUR-POS-ADDRESS
 *
 * Then set "Local SFD URL" in the POS settings to:  http://localhost:8525/
 *
 * Options:
 *   --origin  (required) the POS web address, exactly as in the browser, no trailing slash
 *   --port    port to listen on (default 8525)
 *   --sfd     SFD address (default http://localhost:8524/api/IMSFiscal/GetInvoiceNumberByModel)
 *   --quiet   don't print each request body and full SFD response (printed by default)
 */
import { createServer } from "node:http";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const origin = arg("origin", "").replace(/\/+$/, "");
const port = Number(arg("port", "8525"));
const sfdUrl = arg("sfd", "http://localhost:8524/api/IMSFiscal/GetInvoiceNumberByModel");
const quiet = process.argv.includes("--quiet");

if (!/^https?:\/\/[^/]+$/.test(origin) || !Number.isInteger(port)) {
  console.error("Usage: node pra-sfd-bridge.mjs --origin https://YOUR-POS-ADDRESS [--port 8525] [--sfd URL]");
  process.exit(1);
}

const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Private-Network": "true",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
};

const server = createServer(async (req, res) => {
  const send = (status, body, type = "application/json") => {
    res.writeHead(status, { ...cors, "Content-Type": type });
    res.end(body);
  };

  // Opening http://localhost:PORT/ in a browser tab shows that the bridge is running.
  if (req.method === "GET" && !req.headers.origin) {
    return send(200, `PRA SFD bridge is running.\nAccepting requests from: ${origin}\nForwarding to: ${sfdUrl}\n`, "text/plain");
  }

  // Only the POS may use the bridge — other websites open in the browser are refused.
  if (req.headers.origin !== origin) {
    console.error(
      `${new Date().toISOString()} Refused request from origin ${req.headers.origin ?? "(none)"} — ` +
        `the bridge was started with --origin ${origin}. Restart it with the POS address exactly as the browser shows it.`,
    );
    return send(403, JSON.stringify({ Code: "403", Response: "Origin not allowed" }));
  }
  if (req.method === "OPTIONS") return send(204, "");
  if (req.method !== "POST") return send(405, JSON.stringify({ Code: "405", Response: "POST only" }));

  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    if (!quiet) console.log(`${new Date().toISOString()} → SFD request body:\n${body.toString("utf8")}`);
    const sfd = await fetch(sfdUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(7000),
    });
    const text = await sfd.text();
    console.log(`${new Date().toISOString()} ← SFD HTTP ${sfd.status} ${quiet ? text.slice(0, 200) : text}`);
    send(sfd.status, text, sfd.headers.get("content-type") ?? "application/json");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`${new Date().toISOString()} SFD not reachable at ${sfdUrl}: ${message}`);
    send(502, JSON.stringify({ Code: "502", Response: `SFD not reachable: ${message}` }));
  }
});

// 127.0.0.1 only: the bridge is never reachable from other computers.
server.listen(port, "127.0.0.1", () => {
  console.log(`PRA SFD bridge listening on http://localhost:${port}/  →  ${sfdUrl}`);
  console.log(`Accepting requests from ${origin}`);
});
