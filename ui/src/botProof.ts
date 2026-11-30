const protectedPath = (p: string) =>
  /^\/api\/account\/auth\/(register|login|recover)$/.test(p) ||
  p === "/api/chat" ||
  p === "/api/items" ||
  p === "/api/items/serial-scan" ||
  p === "/api/account/lost-posts" ||
  /^\/api\/account\/lost-posts\/[^/]+\/similar$/.test(p) ||
  p === "/api/account/support/checkout";
let loader: Promise<void> | undefined;
export async function botProof(path: string, method: string) {
  if (method !== "POST" || !protectedPath(path)) return "";
  const r = await fetch("/api/public/bot-config");
  if (!r.ok)
    throw Error("Security configuration is unavailable. Retry shortly.");
  const config = await r.json();
  if (!config.enabled) return "";
  if (!config.siteKey)
    throw Error(
      "The administrator must finish configuring the security check.",
    );
  const browser = window as any;
  if (!browser.turnstile) {
    loader ??= new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loader = undefined;
        reject(Error("Security check could not load. Check your connection."));
      };
      document.head.appendChild(s);
    });
    await loader;
  }
  return new Promise<string>((resolve, reject) => {
    const panel = document.createElement("section");
    panel.className = "bot-challenge";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Security check");
    const label = document.createElement("p");
    label.textContent = "Complete the security check to continue.";
    const box = document.createElement("div");
    panel.append(label, box);
    document.body.append(panel);
    let id: string,
      done = false;
    const finish = (token?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (id) browser.turnstile.remove(id);
      panel.remove();
      token
        ? resolve(token)
        : reject(Error("The security check was not completed. Please retry."));
    };
    const timer = setTimeout(() => finish(), 90000);
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.onclick = () => finish();
    panel.append(cancel);
    try {
      id = browser.turnstile.render(box, {
        sitekey: config.siteKey,
        action: "foundyou",
        callback: (t: string) => finish(t),
        "error-callback": () => finish(),
        "expired-callback": () => finish(),
      });
    } catch {
      finish();
    }
  });
}
