/** Keeps time in a worker, because browsers slow a page's own timers when its tab is hidden. */
setInterval(() => postMessage(0), 25);
