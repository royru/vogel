// Opening stay.html answers "204 No Content", which makes Chrome cancel the visit and keep the current page.
// Without a content type, Chrome would list it as a failed download.
addEventListener('fetch', e => {
  if (new URL(e.request.url).pathname === '/stay.html') e.respondWith(new Response(null, { status: 204, headers: { 'Content-Type': 'text/html' } }));
});
