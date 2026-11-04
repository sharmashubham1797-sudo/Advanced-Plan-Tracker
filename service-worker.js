
"use strict";

const CACHE_NAME = "plan-tracker-v3";

const APP_FILES = [
    "./index.html",
    "./style.css",
    "./manifest.json",
    "./js/storage.js",
    "./js/app.js"
];

/* INSTALL */
self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(APP_FILES))
            .then(() => self.skipWaiting())
            .catch(error => {
                console.error("Service Worker installation failed:", error);
                throw error;
            })
    );
});

/* ACTIVATE */
self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(cacheNames => Promise.all(
                cacheNames.map(cacheName => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            ))
            .then(() => self.clients.claim())
    );
});

/* FETCH */
self.addEventListener("fetch", event => {
    const request = event.request;

    if (request.method !== "GET") return;

    const url = new URL(request.url);

    if (url.origin !== self.location.origin) return;

    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then(response => {
                    if (response && response.ok) {
                        const copy = response.clone();

                        caches.open(CACHE_NAME)
                            .then(cache => cache.put("./index.html", copy));
                    }

                    return response;
                })
                .catch(async () => {
                    const cached = await caches.match("./index.html");

                    return cached || new Response(
                        "Plan Tracker is unavailable offline.",
                        {
                            status: 503,
                            headers: {
                                "Content-Type": "text/plain; charset=utf-8"
                            }
                        }
                    );
                })
        );

        return;
    }

    event.respondWith(
        caches.match(request)
            .then(async cached => {
                if (cached) return cached;

                const response = await fetch(request);

                if (response && response.ok && response.type === "basic") {
                    const copy = response.clone();

                    caches.open(CACHE_NAME)
                        .then(cache => cache.put(request, copy));
                }

                return response;
            })
    );
});

/* SKIP WAITING */
self.addEventListener("message", event => {
    if (event.data && event.data.action === "SKIP_WAITING") {
        self.skipWaiting();
    }
});
