# Fotos de perfil em staging

No projeto Supabase de staging, crie o bucket privado `scalify-avatars`, com limite de 2 MiB. O Perfil aceita fotos originais JPG, PNG ou WebP de até 2 MB (2.000.000 bytes) e até 20 megapixels. Após o recorte, o servidor salva apenas o avatar JPEG de 256 × 256 px, com até 512 KB.
No Coolify, configure `SCALIFY_STORAGE_URL` com a URL do projeto de testes (https://<referência>.supabase.co) e `SCALIFY_STORAGE_KEY` com a chave service_role JWT desse projeto, somente no ambiente de execução.
A aplicação verifica a sessão do Scalify antes de entregar a foto e aceita mudanças somente para a conta autenticada.
Inclua o bucket e o PostgreSQL no plano de backup e confirme a recuperação em um destino isolado.
