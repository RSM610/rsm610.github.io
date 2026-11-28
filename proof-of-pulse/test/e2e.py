"""End-to-end: local chain (chainId 43113) + tracking dashboard with a fake wallet + phone page with synthetic motion."""
import os, time, sys
from playwright.sync_api import sync_playwright

RPC = "http://127.0.0.1:8545"
BASE = "http://localhost:8000"
OUT = os.path.dirname(os.path.abspath(__file__)) + "/"
SHIM = """
// Fake Core extension: exposes window.avalanche and announces itself via EIP-6963, like the real one.
(() => {
  const provider = {
    async request({ method, params }) {
      if (method.startsWith('wallet_')) return null;
      if (method === 'eth_requestAccounts') method = 'eth_accounts';
      const r = await fetch('%s', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params: params || [] }) });
      const j = await r.json();
      if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; e.data = j.error.data; throw e; }
      return j.result;
    },
    on() {}, removeListener() {}
  };
  window.avalanche = provider;
  const info = { uuid: 'test-core', name: 'Core', rdns: 'app.core.extension',
    icon: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#E84142"/></svg>') };
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info, provider }) }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
})();
""" % RPC

def rpc(method, params):
    import json, urllib.request
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(), headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())["result"]

def remix_style_deploy(oracle):
    """Deploy exactly like Remix would: compiled bytecode + constructor(oracle), 0.5 AVAX value."""
    import json
    art = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ProofOfPulse.json")))
    acct = rpc("eth_accounts", [])[0]
    data = art["bytecode"] + oracle[2:].lower().rjust(64, "0")
    h = rpc("eth_sendTransaction", [{"from": acct, "data": data, "value": hex(5 * 10**17), "gas": hex(3_000_000)}])
    for _ in range(50):
        rc = rpc("eth_getTransactionReceipt", [h])
        if rc: return rc["contractAddress"]


def wait_js(page, fn, arg=None, timeout=20000):
    """Poll a JS function from outside the page (page CSP forbids eval, so no wait_for_function)."""
    end = time.time() + timeout / 1000
    while time.time() < end:
        if page.evaluate(fn, arg): return
        time.sleep(0.15)
    raise TimeoutError(fn)

def motion(page, gs, gap=20):
    page.evaluate("""async ([gs, gap]) => { for (const g of gs) {
        window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 0, y: 0, z: g * 9.81 } }));
        await new Promise(r => setTimeout(r, gap)); } }""", [gs, gap])

def log_has(dash, text, timeout=20000):
    wait_js(dash, "t => document.querySelector('#log').textContent.includes(t)", text, timeout)

def activity_ok(phone, n, timeout=20000):
    wait_js(phone, "n => [...document.querySelectorAll('#activity li')].filter(li => li.lastChild.textContent === '✓').length >= n", n, timeout)

def scan(phone, idx, n_ok):
    phone.locator("#scans button").nth(idx).click()
    activity_ok(phone, n_ok)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    errors = []
    def watch(pg, name):
        pg.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
        pg.on("console", lambda m: errors.append(f"{name} CSP: {m.text}") if "Content Security Policy" in m.text or "Refused to" in m.text else None)
        pg.on("dialog", lambda d: (errors.append(f"{name}: XSS dialog fired: {d.message}"), d.dismiss()))
    phone = b.new_page(viewport={"width": 412, "height": 915}, device_scale_factor=2)
    watch(phone, "phone")
    phone.goto(f"{BASE}/device.html?rpc={RPC}")
    phone.click("#genKey")
    oracle = phone.inner_text("#oracleAddr").strip(); print("oracle:", oracle)

    dash = b.new_page(viewport={"width": 1440, "height": 1000})
    dash.add_init_script(SHIM)
    watch(dash, "dash")
    dash.goto(f"{BASE}/dashboard.html?rpc={RPC}")
    dash.wait_for_selector("#connectCore:not([hidden])", timeout=5000)
    dash.click("#connectCore"); dash.wait_for_selector("text=Connected with Core")
    print("header chip:", dash.inner_text("#walletChip"))
    customer = dash.evaluate("window.avalanche.request({method:'eth_accounts'})")[3]
    dash.fill("#oracleIn", oracle)
    dash.fill("#cAddr", "0x000000000000000000000000000000000000dEaD"); dash.click("#useAddr"); log_has(dash, "No contract at that address")
    addr = remix_style_deploy(oracle); print("deployed (Remix-style):", addr)
    dash.fill("#cAddr", addr); dash.click("#useAddr"); log_has(dash, "✓ Using contract")
    dash.click("#sendGas"); log_has(dash, "✓ Send fuel to sensor")
    dash.fill("#benIn", customer)

    # Shipment A: Islamabad -> Peshawar, delivered safely
    dash.fill("#labIn", "Laptop (refurbished)"); dash.fill("#fromIn", "Islamabad"); dash.fill("#toIn", "Peshawar")
    dash.click("#create"); log_has(dash, "Islamabad → Peshawar")
    phone_link = dash.inner_text("#phoneLink")
    phone.goto(phone_link)
    phone.wait_for_selector("#scans button")
    nA = phone.locator("#scans button").count()
    print("shipment A scan buttons:", [phone.locator('#scans button').nth(i).inner_text().replace('\n', ' / ') for i in range(nA)])
    ok = 0
    for i in range(nA - 1):  # all plan scans, skip live GPS
        ok += 1; scan(phone, i, ok)

    # Shipment B: Lahore -> Karachi, damaged
    dash.fill("#labIn", "Handmade ceramic dinner set"); dash.fill("#fromIn", "Lahore"); dash.fill("#toIn", "Karachi")
    dash.click("#create"); log_has(dash, "Lahore → Karachi")
    phone.click("#reset"); wait_js(phone, "() => document.querySelector('#pRoute').textContent.includes('Karachi')")
    nB = phone.locator("#scans button").count()
    print("shipment B scan buttons:", [phone.locator('#scans button').nth(i).inner_text().replace('\n', ' / ') for i in range(nB)])
    ok += 1; scan(phone, 0, ok)   # picked up
    ok += 1; scan(phone, 1, ok)   # first hub
    phone.click("#arm"); phone.wait_for_selector("text=Watching", timeout=10000)
    motion(phone, [1.0, 1.1, 0.9, 1.2] * 5)
    motion(phone, [1.3, 1.7, 1.9, 1.4, 1.0])   # rough handling (>=1.5 g, <2.5 g)
    ok += 1; activity_ok(phone, ok)
    dash.keyboard.press("s"); time.sleep(3)
    dash.screenshot(path=OUT + "shot_dash_transit.png", full_page=True)
    time.sleep(4.2)
    motion(phone, [0.2, 0.1, 0.1, 0.15, 0.1, 3.1, 3.6, 2.2, 1.0], gap=25)  # drop
    wait_js(phone, "() => document.querySelector('#result').textContent.includes('Seller paid')")
    print("phone result:", phone.inner_text("#result").replace("\n", " | "))
    dash.wait_for_selector("#overlay.show", timeout=10000); time.sleep(0.6)
    dash.screenshot(path=OUT + "shot_dash_overlay.png")
    dash.click("#overlay")
    ok += 1
    nB2 = phone.locator("#scans button").count()
    ok += 1; scan(phone, nB2 - 4, ok)  # second hub
    ok += 1; scan(phone, nB2 - 3, ok)  # out for delivery
    ok += 1; scan(phone, nB2 - 2, ok)  # delivered
    phone.screenshot(path=OUT + "shot_phone.png", full_page=True)
    time.sleep(3.5)
    dash.screenshot(path=OUT + "shot_dash_final.png", full_page=True)
    print("KPIs:", [dash.inner_text(f"#{k}") for k in ["kShip", "kTransit", "kDamaged", "kSafe", "kPaid", "kPool"]])
    print("headline:", dash.inner_text("#dHead"), "| grade:", dash.inner_text("#grade"))
    dash.click(".ship >> nth=1"); time.sleep(2)
    print("shipment A headline:", dash.inner_text("#dHead"))
    dash.screenshot(path=OUT + "shot_dash_safe.png")
    # Attack: book a shipment whose text fields contain HTML/JS. Nothing may execute.
    dash.keyboard.press("s")
    dash.fill("#labIn", '<img src=x onerror=alert("label")>'); dash.fill("#fromIn", '<img src=x onerror=alert(1)>'); dash.fill("#toIn", '<svg onload=alert(2)>')
    dash.click("#create"); log_has(dash, "onerror=alert(1)> →", timeout=20000)
    phone.click("#reset"); wait_js(phone, "() => document.querySelector('#pLabel').textContent.includes('onerror')")
    time.sleep(3)
    txt = phone.locator("#scans button").first.inner_text()
    print("phone renders attack text literally:", "<img" in txt, "| list shows literal:", "<img" in dash.inner_text("#list"))
    landing = b.new_page(); watch(landing, "landing"); landing.goto(f"{BASE}/index.html"); time.sleep(1)
    print("list tags customer parcels:", dash.locator(".mine").count() == 0 and "(seller connected, none tagged)")
    print("errors:", errors)
    b.close()
    sys.exit(1 if errors else 0)
