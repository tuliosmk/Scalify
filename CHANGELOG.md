# Histórico do Scalify

## 0.4.1

- O tema é aplicado imediatamente e a preferência é salva em segundo plano.

- Menu lateral no celular, navegação horizontal no desktop e cabeçalho e filtros fixos nas Escalas.
- Busca nas escalas por vários termos, incluindo data, culto, função e pessoa.

## 0.4.0

- Seis temas visuais com escolha pessoal, tipografia Manrope e Inter e marca oficial adaptada ao tema.

## 0.3.17

- O histórico de eventos cancelados exibe um resumo para a equipe autorizada, com total de atribuições, detalhes e acesso à reativação nas datas permitidas.

## 0.3.16

- O Mural de Trocas mostra a data e a hora registradas na aprovação.
- Eventos sem atribuições ativas saem da lista padrão. O filtro de eventos cancelados permite consultar o histórico e recuperar atividades com a permissão existente.

## 0.3.15

- Admins e supervisores podem cancelar todas as atribuições ativas do card de um evento em uma única ação.
- A confirmação lista a data, o evento e as atribuições afetadas. Os demais eventos permanecem disponíveis.

## 0.3.14

- Um aviso antigo de escala explica quando a atribuição foi alterada ou cancelada e evita destacar a função de outra pessoa.

## 0.3.13

- A tela de criação de senha tem controles independentes de Mostrar e Ocultar dentro de cada campo.
- A regra de tamanho aparece junto à nova senha, e a divergência é sinalizada junto à confirmação.

## 0.3.12

- Admins podem editar o login e redefinir a senha das contas da equipe. O Owner pode fazer isso para outros Admins.
- Na criação e na redefinição, é possível definir ou gerar uma senha temporária. A troca é obrigatória no primeiro acesso com essa senha.

## 0.3.11

- Mostra as escalas de hoje em diante por padrão. O filtro Reexibir escalas passadas inclui o histórico quando ativado.
- Ao abrir um aviso de uma escala passada, o histórico é exibido para destacar a atribuição.

## 0.3.10

- O seletor exibe Claro ou Escuro de acordo com o tema ativo.
- A confirmação fica disponível para atribuições de hoje ou futuras. Atribuições passadas sem confirmação continuam pendentes no histórico.
- Na primeira inicialização local em modo demonstração, a senha é informada no terminal ou pela variável SCALIFY_DEMO_PASSWORD.

## 0.3.9

- Identifica a escala em cada aviso da Central com a data, o turno e a função.
- Distingue avisos sobre a atribuição assumida e a atribuição deixada em trocas aprovadas.

## 0.3.8

- Exibe a data e a hora de cada aviso na Central, no horário de São Paulo.
- Envia um push de teste ao ativar os avisos do dispositivo e registra a aceitação pelo provedor.

## 0.3.7

- Notifica os voluntários sobre cancelamento ou substituição de atribuições publicadas.
- Destaca o card e a função ao abrir um aviso em Escalas.
- Atualiza inscrições Web Push vinculadas a uma chave anterior e registra falhas de entrega no servidor.

## 0.3.6

- A Central abre e destaca o pedido aprovado no Mural, ou a atribuição correspondente em Escalas. Abrir uma solicitação deixa a confirmação a cargo do voluntário.

## 0.3.5

- Changelog com resumo na primeira entrada e histórico completo sob demanda. A Central e o changelog rolam por dentro no celular e preservam a posição de Escalas.

## 0.3.4

- Central de notificações no cabeçalho, com avisos de escala publicada, troca aprovada, confirmação e lembrete.
- Ative avisos no dispositivo pela Central. O lembrete usa o horário de início cadastrado para o turno.

## 0.3.3

- Instale o Scalify pelo navegador para abrir o Painel de Escalas em uma janela própria.

## 0.3.2

- Nova tela de login Painel de Escalas, com a marca Scalify e campos legíveis nos temas claro e escuro.

## 0.3.1

- O Mural pausa novas ofertas enquanto uma decisão está pendente. Recusar a oferta reabre o pedido.
- O Admin convidado pode decidir sobre a oferta quando o solicitante também é Admin ou Owner. O Owner pode aprovar uma troca da qual participa.
- Escalas explica quando a troca da própria atribuição precisa de aprovação e por que nenhuma outra atribuição é compatível.

## 0.3.0

- Escalas publicadas podem ser confirmadas pelo voluntário. Admins e Supervisores podem gerenciar trocas e atividades diretamente no card.
- Alterações na própria atribuição aguardam a decisão de outro Admin ou Owner.
- Importação incremental com revisão de divergências preserva atribuições que não vieram no arquivo.
- Configurações de Pessoas incluem os perfis Owner e Supervisor e a revisão dos vínculos com a escala.
- O cabeçalho mostra a versão e dá acesso ao histórico. É possível alternar entre modo claro e escuro.
- Escolha uma foto no Perfil. Ela pode aparecer nas escalas e no Mural quando o armazenamento de avatares está configurado.
