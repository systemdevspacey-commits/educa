# Educa — plataforma local

## Abrir a plataforma

Execute `INICIAR-EDUCA.cmd` e abra http://127.0.0.1:5174. O iniciador prepara o PostgreSQL na porta 55432 e serve a aplicação na porta 5174, somente em 127.0.0.1. Mantenha a janela aberta durante o uso.

Contas existentes continuam válidas. Para uma instalação sem administrador, execute `npm.cmd run db:setup` com PostgreSQL ativo e depois `npm.cmd run admin:create`. Informe nome e e-mail no terminal. O comando cria o primeiro administrador com senha temporária em `.local/PRIMEIRO-ACESSO.txt`. Troque a senha ao entrar e remova esse arquivo. Se já existir administrador ativo, use a tela Usuários para novos cadastros.

## Funções disponíveis

- **Currículo e estratégias:** alinhamento com o referencial do município e abordagens específicas de recursos pedagógicos, como Espaço Oceano. PDFs publicados pelo administrador.
- **Formação — Fórum dos professores:** conversas e respostas entre professores e administradores.
- **Formação — Atividades:** PDFs publicados pelo administrador e provas online cadastradas por professores ou administradores. O responsável define se a solicitação de certificado exige apenas conclusão ou uma nota mínima.
- **Formação — Mural de compartilhamento:** todos os usuários podem publicar mensagens, responder e compartilhar PDFs. O autor pode remover suas publicações; o administrador pode moderar todas.
- **Formação — Certificação:** alunos solicitam certificados após atender à regra da prova. O professor responsável recebe o pedido, preenche o nome e a data de emissão, confere a prévia e emite o PDF para o aluno.
- **Material didático — Apostila:** apostilas em PDF publicadas pelo administrador.
- **Usuários:** área exclusiva do administrador para criar acessos, editar nome/perfil, suspender contas e gerar recuperação de senha.

Catálogo de cursos, matrículas, favoritos, calendário, tarefas de estudo, aulas ao vivo, vídeos, relatórios e convites não fazem parte do fluxo atual. As provas atuais ficam em Atividades; as antigas ações de API de avaliações não são aceitas. Os dados históricos permanecem no banco, sem aparecer no novo portal.

## Usuários e acesso

O administrador cria usuários informando nome, e-mail, perfil e senha temporária com pelo menos 10 caracteres. A pessoa deve trocar a senha no primeiro acesso. Os perfis são Administrador, Professor e Aluno (identificador interno student).

Somente o administrador gerencia contas. Professores acessam os materiais e participam do fórum e do mural. Usuários acessam os materiais e o mural; o fórum é reservado aos professores e administradores. As permissões são verificadas no servidor.

Não há cadastro público ou por convite. Os antigos convites são revogados durante a preparação do banco. E-mail e senha temporária devem ser entregues diretamente pelo administrador; não há envio automático de e-mail.

A recuperação de senha funciona por código de uso único, válido por 24 horas, gerado na edição do usuário. A pessoa informa o código em **Esqueci minha senha**. A redefinição invalida as sessões anteriores.

Suspender uma conta bloqueia seu acesso e encerra suas sessões, preservando os registros. O administrador não pode retirar o próprio acesso administrativo. As sessões duram até oito horas e **Sair da conta** encerra a sessão no servidor.

## PDFs e continuidade da leitura

Os PDFs (até 20 MB) ficam armazenados no PostgreSQL e são entregues apenas a usuários autenticados. O visualizador PDF.js abre os documentos dentro da plataforma, com navegação por páginas, zoom e texto extraído para leitura acessível. PDFs digitalizados sem camada de texto não têm transcrição automática.

A seção, o documento e a página atual são salvos por usuário no banco. Após novo login ou atualização da página, a plataforma abre diretamente o ponto salvo. Cada PDF também guarda sua última página de leitura. Se um material tiver sido removido, a plataforma retorna à seção. Falhas de salvamento aparecem na tela com opção de tentar novamente. A retomada corresponde à página do documento, sem salvar o deslocamento dentro dela.

Na seção de recursos, o administrador pode informar um nome, como **Espaço Oceano**, para identificar a abordagem. No mural, primeiro compartilhe o PDF e depois selecione-o ao publicar uma mensagem, se desejar associar o texto ao arquivo.

## Provas e certificados

1. O professor abre **Atividades → Cadastrar prova**, informa título, orientações, questões de múltipla escolha, alternativas corretas e a regra de certificação: basta concluir ou atingir uma nota mínima de 0 a 100%.
2. O aluno inicia a prova em Atividades. As respostas são salvas automaticamente e uma tentativa em andamento pode ser retomada. É necessário responder todas as questões antes de finalizar. A correção e a liberação do certificado são verificadas no servidor.
3. Após cumprir a regra, o aluno clica em **Solicitar certificado**, no resultado da prova ou em Certificação. Se não atingir a nota mínima, pode tentar novamente enquanto a prova estiver disponível.
4. Em **Certificação**, o professor responsável vê os pedidos de suas provas. O menu exibe a quantidade pendente e atualiza periodicamente. Administradores podem acompanhar e emitir todos os pedidos.
5. Ao abrir o pedido, o professor preenche o nome do aluno e escolhe a data de emissão. **Visualizar certificado** exibe uma prévia do PDF; qualquer alteração no nome ou na data exige nova prévia na interface. Após conferir, **Emitir e disponibilizar ao aluno** registra o PDF emitido.
6. O aluno abre ou baixa seu documento em Certificação. Outros alunos e professores que não são responsáveis pela prova não acessam o documento.

O modelo utilizado é `certificado_editavel Neuroverso SKY X.pdf`, na raiz do projeto. Os campos `participante` e `local_data` são preenchidos automaticamente. Nome e data são incorporados ao PDF final; a arte e as assinaturas visuais do modelo são preservadas. Não é criada uma nova assinatura digital criptográfica. O período da formação (15 a 19 de fevereiro de 2027), a carga horária e os demais textos continuam conforme o modelo. A data escolhida pelo professor substitui a data na linha “Rio das Ostras”.

O nome é centralizado e o tamanho da fonte se ajusta ao espaço disponível. A fonte original suporta letras e acentos portugueses; caracteres fora dessa fonte são recusados com mensagem de erro. A emissão é única por aluno/prova e o PDF fica persistido no banco. Cliques repetidos não criam pedidos nem emissões duplicadas. A prova conserva sua regra e suas questões em cada tentativa; os gabaritos não são enviados ao aluno. O professor pode encerrar ou reabrir novos acessos à prova; tentativas já iniciadas e solicitações elegíveis permanecem disponíveis.

## Dados e desenvolvimento

- Banco local persistente: `.local/pgdata`. Não apague essa pasta.
- Conexão e endereço: `DATABASE_URL` e `APP_URL` em `.env.local`, ignorado pelo Git.
- Migrações PostgreSQL: `db/migrations/001_postgresql.sql`, `002_portal.sql` e `003_certificates.sql`, aplicadas de forma idempotente por `npm.cmd run db:setup` e pelo iniciador.
- As novas tabelas `portal_materials`, `portal_reading`, `portal_positions` e `portal_posts` guardam materiais, leitura, continuidade e interações.
- `portal_exams`, `portal_exam_attempts` e `portal_certificate_requests` guardam as provas, tentativas, solicitações e PDFs emitidos.
- Arquivos de Drizzle/D1 anteriores são históricos; não os aplique no PostgreSQL.
- O worker e os recursos do PDF.js são copiados da dependência local para `public/pdfjs` antes do desenvolvimento/build e ao iniciar. Não há dependência de CDN para os PDFs.

Requisitos: Node.js 22.18 ou superior, npm e PostgreSQL. No Windows use `npm.cmd` se scripts PowerShell estiverem bloqueados.

```powershell
npm.cmd install
node scripts/start-local.mjs --dev
# Em outro terminal:
node node_modules/typescript/bin/tsc --noEmit --incremental false
node --env-file=.env.local scripts/qa-portal.mjs --browser
node --env-file=.env.local scripts/qa-certificates.mjs --browser
```

O teste usa contas e PDFs temporários e remove os registros criados ao terminar. A opção `--browser` usa o Chrome instalado no Windows para verificar visualização, retomada, navegação e responsividade. Sem essa opção, executa apenas os testes de API. Capturas são salvas em `outputs/`. Os testes anteriores pertencem à versão antiga e não representam o fluxo atual.

Para compilar, encerre o servidor de desenvolvimento e execute `npm.cmd run build`. O iniciador usa a compilação existente; execute o build após alterações antes de iniciar a versão de produção. Para recarregamento durante o desenvolvimento, use `node scripts/start-local.mjs --dev`.

Esta revisão é local. Não houve publicação do site. O runtime atual usa Node e PostgreSQL; a configuração antiga do Sites não representa essa arquitetura.
