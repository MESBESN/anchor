const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(process.env.ANCHOR_SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const payload = "1." + (Date.now() + 600000);
const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
const token = payload + "." + Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
const H = { Cookie: "anchor_session=" + token };
const base = process.argv[2] ?? "http://localhost:3111";
let bad = 0;
for (const p of ["/", "/review", "/habits", "/quotes", "/lessons", "/profile", "/settings", "/add"]) {
  const r = await fetch(base + p, { headers: H, redirect: "manual" });
  const b = await r.text();
  const err = b.includes("Application error");
  if (err || (r.status !== 200 && r.status !== 307)) bad++;
  console.log(p.padEnd(10), r.status, err ? "APP ERROR" : "ok");
}
const anon = await fetch(base + "/habits", { redirect: "manual" });
console.log("anonymous /habits ->", anon.status, anon.status === 307 ? "(redirected to login, correct)" : "LEAK");
const review = await (await fetch(base + "/review", { headers: H })).text();
console.log("review shows quote as cue:", /entry-card-quote/.test(review));
console.log("review hides the lesson:", !review.includes("review-lesson"));
console.log(bad === 0 ? "\nall pages render" : `\n${bad} page(s) broken`);
