// Temporary front-end access gate, not server-side authentication.
const VERIFIER = Object.freeze({
  salt: "6cf0f49d0116265a74a28137245c4663",
  digest: "d0a1e5ecdee78820f70348dd83ed142534c872025bad0612480f195d58ee3929",
  iterations: 210000,
});
const SESSION_KEY = "coffee-surviors:pages-access";
const bytes = hex => Uint8Array.from(hex.match(/../g), v => parseInt(v, 16));

export async function verifyPlayPassword(password, verifier = VERIFIER) {
  if (typeof password !== "string" || !password || password.length > 128) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const result = new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: bytes(verifier.salt), iterations: verifier.iterations, hash: "SHA-256",
  }, key, 256));
  const expected = bytes(verifier.digest);
  let mismatch = result.length ^ expected.length;
  for (let i = 0; i < result.length; i++) mismatch |= result[i] ^ expected[i];
  return mismatch === 0;
}

export async function requestPlayPassword({verifier = VERIFIER} = {}) {
  const root = document.documentElement;
  const unlock = () => root.removeAttribute("data-pages-locked");
  try {
    if (sessionStorage.getItem(SESSION_KEY) === verifier.digest) {
      unlock();
      return;
    }
  } catch { /* Browsers blocking session storage still require the password. */ }
  const panel = document.createElement("main");
  panel.id = "pages-password-lock";
  panel.innerHTML = `<form>
    <h1>私人遊戲</h1>
    <p>請輸入遊玩密碼。</p>
    <label for="pages-play-password">密碼</label>
    <input id="pages-play-password" type="password" autocomplete="current-password" maxlength="128" required>
    <button type="submit">進入遊戲</button>
    <p role="status" aria-live="polite"></p>
  </form>`;
  const form = panel.querySelector("form");
  const input = panel.querySelector("input");
  const button = panel.querySelector("button");
  const status = panel.querySelector('[role="status"]');
  document.body.append(panel);
  input.focus();
  await new Promise(resolve => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      status.textContent = "驗證中…";
      try {
        if (await verifyPlayPassword(input.value, verifier)) {
          input.value = "";
          try { sessionStorage.setItem(SESSION_KEY, verifier.digest); } catch {}
          panel.remove();
          unlock();
          resolve();
          return;
        }
        status.textContent = "密碼不正確，請重試。";
      } catch {
        status.textContent = "無法驗證密碼，請使用支援 Web Crypto 的 HTTPS 瀏覽器。";
      }
      input.value = "";
      button.disabled = false;
      input.focus();
    });
  });
}
