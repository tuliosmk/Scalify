self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || url.pathname !== '/') return;
  event.respondWith(fetch(request).catch(() => new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Scalify</title><body style="font:1rem system-ui;padding:1.5rem">
    <main><h1>Sem conexão</h1><p>Conecte-se à internet para consultar escalas e trocas.</p>
    <p><a href="/">Tentar novamente</a></p></main></body></html>`,
    {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}}
  )));
});

self.addEventListener('push', event => {
  const data = event.data?.json() || {};
  event.waitUntil(self.registration.showNotification('Scalify', {
    body: 'Você tem uma nova notificação no Painel de Escalas.',
    icon: '/scalify-192.png', tag: data.tag
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/?notificacoes=1'));
});
