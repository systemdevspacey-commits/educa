# Educa

Plataforma de currículo, formação de professores e materiais didáticos em PDF. Acesso por e-mail e senha; somente administradores criam usuários.

Em Atividades, professores cadastram provas online e definem a regra de certificação. Alunos que cumprirem a regra podem solicitar o certificado; o professor preenche nome e data no modelo Neuroverso SKY X, confere a prévia e disponibiliza o PDF ao aluno.

Para abrir neste computador, execute `INICIAR-EDUCA.cmd` e acesse http://127.0.0.1:5174.

Contas existentes continuam válidas. Em uma instalação sem administrador, prepare o banco com `npm.cmd run db:setup` e execute `npm.cmd run admin:create`. Os dados temporários serão salvos em `.local/PRIMEIRO-ACESSO.txt`, com troca obrigatória da senha no primeiro acesso.

Leia [GUIA.md](./GUIA.md) para funções, permissões e desenvolvimento.

Runtime: Next.js + React + PostgreSQL. Alterações locais, sem publicação. Credenciais e dados locais são ignorados pelo Git.
