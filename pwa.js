if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => {
    console.warn('Não foi possível inicializar a instalação do Scalify.', error);
  });
}
