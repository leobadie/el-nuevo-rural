/*
 * Fabrica public/cartel/despierto.mp4: el video mínimo que mantiene despierto al TV
 * (SPEC-cartel-tv-en-vivo.md, punto 29).
 *
 * Por qué H.264 y no el webm de antes: en el local (08/12/2026) las 9 teles sin video
 * pusieron el protector de pantalla y la única que no lo puso fue Carnicería 1, que pasa
 * un video H.264 de verdad. Las teles webOS reproducen el video por un circuito aparte;
 * el webm de 4 px no les contaba como "hay video".
 *
 * El video es casi negro y cambia un poco cada medio segundo (un tono de gris), para
 * que no sea una imagen fija. Se codifica en el navegador con Mediabunny (WebCodecs),
 * con Edge o Chrome porque el Chromium de Playwright no trae H.264.
 *
 * Uso: node scripts/fabricar-despierto.mjs
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const MEDIABUNNY = path.join(process.cwd(), "node_modules", "mediabunny", "dist", "bundles", "mediabunny.min.mjs");
const SALIDA = path.join(process.cwd(), "public", "cartel", "despierto.mp4");

const NAVEGADORES = [
  process.env.NAVEGADOR,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

const executablePath = NAVEGADORES.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error("hace falta Edge o Chrome (H.264)");

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  // WebCodecs solo existe en un contexto seguro: una página https servida en memoria.
  await page.route("https://fabrica.local/", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>despierto</title>" }));
  await page.goto("https://fabrica.local/");
  const libreria = fs.readFileSync(MEDIABUNNY, "utf8");
  const b64 = await page.evaluate(async ({ libreria }) => {
    const url = URL.createObjectURL(new Blob([libreria], { type: "text/javascript" }));
    const mb = await import(url);
    const LADO = 128;
    const FPS = 30;
    const SEGUNDOS = 10;
    const canvas = new OffscreenCanvas(LADO, LADO);
    const ctx = canvas.getContext("2d");
    const target = new mb.BufferTarget();
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const fuente = new mb.CanvasSource(canvas, { codec: "avc", bitrate: 50_000, keyFrameInterval: 1 });
    output.addVideoTrack(fuente, { frameRate: FPS });
    await output.start();
    for (let i = 0; i < FPS * SEGUNDOS; i++) {
      const tono = Math.floor(i / (FPS / 2)) % 2 === 0 ? 0 : 6;
      ctx.fillStyle = `rgb(${tono},${tono},${tono})`;
      ctx.fillRect(0, 0, LADO, LADO);
      await fuente.add(i / FPS, 1 / FPS);
    }
    await output.finalize();
    const out = new Uint8Array(target.buffer);
    let s = "";
    for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
    return btoa(s);
  }, { libreria });
  fs.writeFileSync(SALIDA, Buffer.from(b64, "base64"));
  console.log(`${SALIDA}: ${fs.statSync(SALIDA).size} bytes`);
} finally {
  await browser.close();
}
