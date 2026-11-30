export const sections = {
  referencial: { group: 'Currículo e estratégias', title: 'Referencial do município', description: 'Materiais para alinhar o planejamento ao referencial curricular do município.' },
  recursos: { group: 'Currículo e estratégias', title: 'Abordagens dos recursos', description: 'Orientações específicas para os recursos pedagógicos, como o Espaço Oceano.' },
  forum: { group: 'Formação', title: 'Fórum dos professores', description: 'Um espaço para conversar, trocar experiências e construir práticas em conjunto.' },
  atividades: { group: 'Formação', title: 'Atividades', description: 'Atividades em PDF e provas online para acompanhar sua formação.' },
  mural: { group: 'Formação', title: 'Mural de compartilhamento', description: 'Compartilhe experiências, ideias e materiais com a comunidade.' },
  certificacao: { group: 'Formação', title: 'Certificação', description: 'Solicitações e certificados da formação, emitidos pelo professor responsável.' },
  apostila: { group: 'Material didático', title: 'Apostila', description: 'Consulte as apostilas diretamente no visualizador e continue de onde parou.' },
  usuarios: { group: 'Administração', title: 'Usuários', description: 'Crie os acessos à plataforma e gerencie as contas.' },
} as const;
export type Section = keyof typeof sections;
export type Material = { id:string; title:string; description:string; category:'referencial'|'recursos'|'atividades'|'apostila'|'mural'; resource:string; name:string; size:number; owner:string; page:number; created_at:string };
export type Position = { section:Section; materialId:string|null; page:number };
export type Post = { id:string; channel:'forum'|'mural'; user_id:string; name:string; content:string; parent_id:string|null; material_id:string|null; created_at:string };
