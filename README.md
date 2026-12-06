# Scalify no Coolify

![Logotipo Scalify](scalify-logo-01.svg)

O [ícone da aplicação](scalify-icone-01.svg) aparece no cabeçalho e na aba do navegador.

O Scalify usa o mesmo Supabase já migrado. O container exige que a instalação exista em `verbo_janga.estado` antes de iniciar, para reutilizar as contas, escalas, habilidades e trocas atuais.

## Coolify

Crie uma aplicação a partir de um repositório Git com os arquivos deste pacote na raiz. Para repositório privado, conecte o repositório pelo Git App ou pela deploy key do Coolify.

| Campo | Valor |
|---|---|
| Nome | Scalify |
| Build Pack | Dockerfile |
| Dockerfile Location | /Dockerfile |
| Ports Exposes | 8000 |
| Domains | https://scalify.verbojanga.com |

Em Environment Variables, adicione como variáveis de runtime:

| Variável | Valor |
|---|---|
| `VERBO_JANGA_DATABASE_URL` | A URI PostgreSQL do Session pooler do Supabase já usada na migração, com senha |
| `VERBO_JANGA_CA_PEM` | O conteúdo PEM do certificado CA do Supabase, incluindo as linhas BEGIN e END |

Se o certificado já estiver montado no container, use `PGSSLROOTCERT` com o caminho interno do arquivo. A conexão verifica o certificado e o hostname. Se a URI tiver parâmetros que apontam para um caminho no Windows, remova o parâmetro local `sslrootcert` e use a configuração de certificado acima. Guarde a URI no Coolify como segredo de runtime.

## DNS e verificação

No provedor que administra `verbojanga.com`, configure um registro A chamado `scalify` com o IPv4 público do servidor em que o Coolify implantará esta aplicação. Use AAAA apenas se o proxy também atender pelo IPv6 configurado. Se a aplicação `ordem.verbojanga.com` estiver no mesmo servidor, confira o destino usado para ela para identificar o IP ou a configuração equivalente.

Depois que o DNS resolver, faça o deploy e confirme o HTTPS no Coolify. Abra `https://scalify.verbojanga.com`, entre com a conta existente e confira uma escala conhecida. O health check consulta o backend no Supabase. A verificação no navegador confirma também o domínio, o HTTPS e o login.
