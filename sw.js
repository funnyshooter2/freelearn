// --- MONKEY PATCH BẢO VỆ LỖI ISO-8859-1 ---
// Trình duyệt (Chrome/Edge) sẽ crash nếu HTTP Header chứa ký tự Unicode (không thuộc ISO-8859-1).
// Khi vào Discord hoặc một số web ném Unicode vào Cookie/Header, Scramjet sẽ bị sập. Đoạn mã này chặn hoàn toàn điều đó!
const sanitizeUnicode = (str) => {
    if (typeof str !== 'string') return str;
    return str.replace(/[^\x00-\xFF]/g, c => encodeURIComponent(c));
};

const sanitizeHeaders = (headers) => {
    if (!headers) return headers;
    if (headers instanceof Headers) {
        const clean = new Headers();
        headers.forEach((v, k) => clean.append(k, sanitizeUnicode(v)));
        return clean;
    }
    if (Array.isArray(headers)) return headers.map(([k, v]) => [k, sanitizeUnicode(v)]);
    const clean = {};
    for (const [k, v] of Object.entries(headers)) clean[k] = sanitizeUnicode(v);
    return clean;
};

const _Request = globalThis.Request;
globalThis.Request = new Proxy(_Request, {
    construct(target, args) {
        if (args[1] && args[1].headers) args[1].headers = sanitizeHeaders(args[1].headers);
        return Reflect.construct(target, args);
    }
});

const _fetch = globalThis.fetch;
globalThis.fetch = function(input, init) {
    if (init && init.headers) init.headers = sanitizeHeaders(init.headers);
    return _fetch.call(this, input, init);
};
// ----------------------------------------

importScripts('./scram/scramjet.all.js?v=4');

const { ScramjetServiceWorker } = $scramjetLoadWorker();
const scramjet = new ScramjetServiceWorker();

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));

async function handleRequest(event) {
    await scramjet.loadConfig();
    if (scramjet.route(event)) {
        try {
            return await scramjet.fetch(event);
        } catch(err) {
            console.error('[SW] Scramjet fetch error:', err);
            return new Response(
              "Scramjet Proxy Error: " + err.message + "\n\n(Lỗi định tuyến Wisp hoặc máy chủ tải bị sập)", 
              { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
            );
        }
    }
    return _fetch(event.request);
}

self.addEventListener('fetch', (event) => {
    event.respondWith(handleRequest(event));
});
