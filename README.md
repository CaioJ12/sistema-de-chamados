# Sistema de chamados e agenda

Um site para receber pedidos de trabalho da equipe ("paga esse boleto", "emite a NFe do pedido 4471", "liga pro contador") e transformar esses pedidos numa agenda que a pessoa responsável consegue organizar, cumprir e mostrar depois.

Ele nasceu de um problema simples. Os pedidos chegavam por WhatsApp, por bilhete e no corredor, e nada ficava registrado: quem pediu, quando, se era urgente, se já tinha sido feito. Hoje cada pedido entra com nome, cargo, dia e hora, cai num horário livre da agenda e, quando termina, quem pediu recebe uma devolutiva e pode avaliar o atendimento.

**Demonstração:** https://caioj12.github.io/sistema-de-chamados/

A demonstração roda inteira no navegador, com dados fictícios. Na faixa escura embaixo da tela dá para trocar de perfil e ver o sistema como Administradora, como Gerência ou como alguém do Comercial. Nada do que você fizer lá é salvo: recarregou a página, volta tudo ao início.

## O que cada pessoa vê

O sistema tem três tipos de acesso, e a diferença entre eles é o que mais pesou no desenho.

**Quem abre chamados** (Comercial, Operacional, Jurídico, T.I e os demais cargos) vê só o formulário e os próprios pedidos. Escolhe a importância (baixa, média, alta, urgente), o tipo (pagamento, a receber, cadastrar, ligar, procurar, NFe ou outro), escreve as observações, diz quanto tempo acha que leva e pode anexar boleto, PDF ou XML da nota, print ou foto. Pode pôr na fila, marcar um dia e hora ou criar uma tarefa que se repete (todo dia útil, em dias da semana ou num dia do mês, por 7 dias, 30 dias, até uma data ou sem fim). Em "Meus chamados" acompanha o que está aberto, cancela com motivo se não precisar mais, lê a devolutiva quando o pedido é concluído e dá de 1 a 5 estrelas. Essa pessoa nunca vê a agenda, os horários nem o tempo que cada tarefa levou.

**Diretoria e Gerência** veem a agenda e o histórico, mas não mexem em nada. Podem sugerir mudanças: num chamado só, pela ficha, ou reorganizando o dia inteiro num rascunho e enviando tudo como uma proposta. A agenda só muda se a administradora aceitar.

**A administradora** é quem cumpre os chamados. Ela tem tudo: agenda com arrastar e esticar blocos, botões de iniciar, pausar, retomar e finalizar, horários bloqueados para compromissos, devolutiva para quem pediu, aceite ou recusa de sugestões, cadastro de pessoas, feriados e folgas, cópias de segurança e exportação do histórico em PDF ou Excel.

## As regras da agenda

O expediente padrão é de segunda a sexta, das 07:30 às 17:08, com almoço das 11:40 às 12:40. A administradora muda esses horários em Minha conta, e tudo passa a segui-los: a grade, o encaixe automático, a divisão no almoço, o resumo da manhã e a passagem das pendências no fim do dia. Algumas regras saíram do uso real e valem a pena explicar:

- Um chamado posto "na fila" vai direto para o primeiro horário livre. Se não couber no dia, vai para o próximo dia útil.
- Se alguém escolhe um horário que já está ocupado e o pedido novo é mais urgente, ele fica com o horário e o anterior é remanejado sozinho. Se a urgência for igual ou menor, o site pergunta se a pessoa quer escolher outro horário ou entrar no vago mais próximo.
- Uma atividade que começa antes do almoço e não termina até 11:40 é dividida: para no almoço e continua às 12:40.
- Feriados, folgas e fins de semana são pulados pelo encaixe automático, pelas repetições e pela passagem de pendências.
- Dois minutos depois do fim do expediente, em cada dia útil, uma rotina no banco pausa o que ficou em andamento (guardando o tempo já trabalhado) e passa tudo que não foi concluído para o primeiro horário livre do próximo dia útil.
- "Organizar por relevância" reencaixa a fila do mais urgente para o menos urgente, sem tocar no que foi posicionado à mão, no que tem data escolhida por quem pediu e nas tarefas que se repetem.
- Compromissos (reunião, ida ao banco, consulta) bloqueiam o horário. Ninguém é encaixado ali, e o que já estava naquele intervalo é remanejado para o próximo horário livre. Um compromisso pode se repetir toda semana, todo dia útil ou todo mês.
- Cada chamado tem prazo pela urgência: urgente em 2 horas, alta em 1 dia, média em 3 dias e baixa em 7 dias, contados da abertura. Se a tarefa passa do prazo, ela continua na agenda, mas o trecho depois do prazo fica vermelho, com uma linha na hora em que venceu e quanto passou. A lista tem as visões "Prazo estourado" e "Prazo vence hoje", e o Excel diz se cada chamado foi concluído dentro do prazo.

A aba Histórico mostra o oposto da agenda: em vez do que estava previsto, mostra o que aconteceu. Cada bloco colorido é um trecho real de trabalho, de quando alguém clicou em Iniciar ou Retomar até Pausar ou Finalizar. Duas tarefas feitas ao mesmo tempo aparecem lado a lado, e o topo mostra as horas trabalhadas na semana e a média das avaliações.

A agenda também avisa: no início do expediente chega um resumo do dia no celular (quantas tarefas, quantas urgentes, a primeira do dia e os prazos que vencem), 10 minutos antes de cada tarefa ou compromisso chega um lembrete, e 30 minutos antes de um prazo vencer chega um alerta.

A aba Indicadores (administradora, gerência e diretoria) mostra, para os últimos 30 ou 90 dias, este mês ou o mês passado: a porcentagem de chamados concluídos dentro do prazo, o tempo da abertura à conclusão (mediana), a nota das avaliações, as horas trabalhadas de fato e quantos estão em aberto, com gráficos por semana, por tipo e por setor. Cada gráfico tem a opção de ver os números em tabela.

Em Minha conta, cada pessoa escolhe a aparência do sistema naquele aparelho: automático, claro, escuro ou um dos sete modos de cor (Bola de chiclete, Club, Magic, Jardim, Fliperama, Grafite e Pomar, este ilustrado em aquarela). Há também uma opção de cores para daltonismo, que troca vermelho e verde por azul e laranja nas urgências e nos prazos e funciona junto com qualquer modo.

Nem tudo o que se faz num dia vira chamado. Pelo botão "＋ Atividade feita", a administradora lança depois algo que já fez, como "Limpei o escritório, das 16:10 às 16:55". Essa atividade aparece listrada na agenda e no histórico, para não se confundir com o tempo cronometrado, e o histórico do chamado ganha a tag "Editado manualmente" com o dia e a hora do lançamento. O banco só aceita lançamentos no passado, com no máximo 12 horas, e eles não disparam aviso de chamado novo.

O mesmo vale para quem esquece de clicar em Finalizar. Na ficha do chamado, cada trecho de trabalho real pode ser ajustado, e um chamado que ficou "em andamento" pode ser encerrado no horário certo. O tempo trabalhado é recalculado, o trecho fica listrado e o histórico registra o horário antes e depois do ajuste.

Na lista, além da busca por texto, dá para filtrar por quem pediu e por período de abertura (hoje, 7 dias, 30 dias, este mês, mês passado ou entre duas datas). E toda sexta às 18:00 o sistema gera sozinho uma cópia de segurança em Excel, guardada num bucket privado. Ela abre com um resumo da semana e dos últimos 30 dias, a produtividade por dia (horas trabalhadas, ocupação do expediente, início e fim do trabalho, concluídos dentro e fora do prazo) e por semana, números por tipo e por setor e uma lista detalhada dos chamados; no fim ficam todas as tabelas do banco; a administradora baixa as 12 mais recentes em Minha conta.

## Como é feito

Não há framework nem etapa de build. O site é HTML, CSS e JavaScript puro, dividido por assunto:

| Arquivo | O que faz |
|---|---|
| `index.html`, `styles.css`, `config.js` | estrutura, visual e configuração |
| `app.js` | login, formulário, lista, ficha do chamado, pessoas, conta, exportação |
| `agenda.js` | grade da agenda, arrastar e esticar, organizar por relevância, feriados |
| `historico.js` | agenda do tempo real |
| `sugestoes.js`, `rascunho.js` | sugestões da gestão e reorganização em lote |
| `meus.js`, `anexos.js`, `avisos.js` | área de quem pede, anexos e notificações |
| `sw.js`, `manifest.json` | notificações com o site fechado e instalação no celular |
| `demo.js` | o "banco de mentira" usado na demonstração |
| `supabase/schema.sql` | banco completo: tabelas, regras de acesso, funções e rotinas agendadas |
| `supabase/functions/` | três funções de servidor: cadastro de pessoas, notificações e cópia de segurança |

O back-end é o [Supabase](https://supabase.com): Postgres, login, armazenamento de arquivos e funções. Quase toda a lógica de negócio está no banco, em funções SQL. O site chama `abrir_chamado`, e é o banco que decide o horário, verifica conflito com o almoço e com feriados e remaneja o pedido menos urgente. Assim a regra vale igual para todo mundo, e ninguém consegue contorná-la mexendo no navegador.

A privacidade também fica no banco. As regras de acesso (Row Level Security) fazem com que uma conta do Comercial receba zero linhas ao consultar a tabela de chamados, mesmo que tente pelo console do navegador. Os anexos ficam num bucket privado, e o link de cada arquivo dura cinco minutos.

As notificações usam Web Push, sem serviço pago: o banco chama a função `avisos` quando um chamado é aberto, cancelado, concluído ou avaliado, e também pelas rotinas agendadas (resumo das 07:30, lembretes e alertas de prazo a cada 5 minutos). A função envia para os aparelhos inscritos. No iPhone, a pessoa precisa antes adicionar o site à tela de início (é uma exigência da Apple).

O PDF e o Excel do histórico são gerados no próprio navegador, com [jsPDF](https://github.com/parallax/jsPDF) e [SheetJS](https://sheetjs.com).

## Rodando a demonstração no seu computador

Baixe o repositório e sirva a pasta com qualquer servidor estático. Por exemplo:

```bash
npx http-server . -p 5178
```

Depois abra http://localhost:5178. Abrir o `index.html` direto pelo explorador de arquivos também funciona, mas as notificações e o instalador do celular só funcionam com um servidor.

## Instalando de verdade

Leva uns 20 minutos. Você vai precisar de uma conta gratuita no Supabase e de algum lugar para hospedar arquivos estáticos (Vercel, Netlify ou o próprio GitHub Pages).

1. **Crie o projeto no Supabase.** No painel, crie um projeto novo. Para a agenda funcionar com o horário de Brasília não é preciso mudar nada: o fuso está fixo como `America/Sao_Paulo` nas funções.

2. **Crie o banco.** Abra *SQL Editor*, cole o conteúdo de `supabase/schema.sql` e clique em *Run*. Isso cria as tabelas, as regras de acesso, o bucket de anexos, os feriados nacionais e agenda a rotina das 17:10.

3. **Publique as funções de servidor.** Com a [CLI do Supabase](https://supabase.com/docs/guides/cli) instalada:

   ```bash
   supabase login
   supabase link --project-ref SEU-PROJETO
   supabase functions deploy gerenciar-pessoas
   supabase functions deploy avisos --no-verify-jwt
   supabase functions deploy backup --no-verify-jwt
   supabase secrets set SITE_URL=https://endereco-do-seu-site
   ```

   As funções `avisos` e `backup` não usam a verificação padrão de login porque são chamadas pelo próprio banco. Elas conferem um segredo interno que o `schema.sql` gerou (e a `backup` também aceita um administrador logado).

4. **Ligue as funções ao banco.** De volta ao *SQL Editor*, informe os endereços das funções que você acabou de publicar:

   ```sql
   insert into public.config_privada (chave, valor) values
     ('url_avisos', 'https://SEU-PROJETO.supabase.co/functions/v1/avisos'),
     ('url_backup', 'https://SEU-PROJETO.supabase.co/functions/v1/backup');
   ```

   Sem essas linhas o sistema funciona normalmente, só não envia notificações nem gera a cópia semanal sozinho.

5. **Configure o site.** Em `config.js`, troque `demo: true` por `demo: false` e preencha `url` e `anonKey` com os valores de *Project Settings → API*. A chave `anon` pode ficar no código público: quem protege os dados são as regras do banco.

6. **Ajuste os endereços de login.** Em *Authentication → URL Configuration*, ponha o endereço do seu site em *Site URL* e em *Redirect URLs*. Sem isso, o link de "Esqueci minha senha" aponta para `localhost`.

7. **Publique e faça o primeiro acesso.** Suba a pasta para a hospedagem escolhida e abra o site. Como ainda não existe ninguém, a tela pede para configurar o administrador: a primeira conta criada vira administradora. As outras pessoas você cadastra depois, na aba Pessoas, já com cargo e senha inicial.

## Personalizando

- **Horário de trabalho e almoço**: pela tela, em Minha conta → Horário de trabalho. Os valores ficam na conta do administrador (colunas `expediente_*` e `almoco_*` de `perfis`), pensando no dia em que cada pessoa tiver a própria agenda.
- **Cargos e quem vê a agenda**: `cargos` e `cargosAgenda` em `config.js`, a restrição `perfis_cargo_check` e a função `pode_ver_agenda` no banco.
- **Tipos de chamado e cores**: o objeto `CH` em `config.js` e a restrição de `tipo` na tabela `chamados`.
- **Prazos por urgência**: a tabela `prazos` (horas de cada nível). Mudar ali já vale para os chamados novos.
- **Rotinas**: o resumo e o fim do dia seguem o horário de trabalho sozinhos. A cópia semanal e a janela em que a rotina de 5 minutos roda ficam nas linhas `cron.schedule` do `schema.sql`, em UTC.

## Limitações conhecidas

O sistema foi pensado para uma pessoa cumprindo os chamados. Com mais de um administrador todos veem a mesma agenda, mas não há divisão de tarefas por responsável. Os feriados municipais e estaduais precisam ser cadastrados à mão, e os nacionais vêm preenchidos só até o fim de 2027. Não há conversa dentro do chamado: se quem pediu precisar complementar algo, hoje ele anexa um arquivo ou abre outro pedido.

O `schema.sql` deste repositório foi montado a partir do banco que está em uso, já com o estado final de todas as funções. Se encontrar algum erro ao rodá-lo num projeto novo, abra uma issue.

## Créditos

Projeto de [Caio (CaioJ12)](https://github.com/CaioJ12), desenvolvido com a ajuda do [Claude Code](https://claude.com/claude-code). Os nomes, chamados e números da demonstração são fictícios.

Licença MIT: pode usar, copiar e adaptar, mantendo o aviso de licença.
