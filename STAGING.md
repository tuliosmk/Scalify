# Fotos de perfil em staging

No projeto Supabase de staging, crie o bucket privado `scalify-avatars`, com imagens JPEG e limite de 512 KB.
No Coolify, configure `SCALIFY_STORAGE_URL` com a URL do projeto de testes (https://<referência>.supabase.co) e `SCALIFY_STORAGE_KEY` com a chave service_role JWT desse projeto, somente no ambiente de execução.
A aplicação verifica a sessão do Scalify antes de entregar a foto e aceita mudanças somente para a conta autenticada.
Inclua o bucket e o PostgreSQL no plano de backup e confirme a recuperação em um destino isolado.
