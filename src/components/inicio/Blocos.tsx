import { Fragment, type ReactNode } from 'react';

// Lista de blocos do Início do vendedor (docs/159): cada frente acrescenta o seu cartão sem mexer no
// resto da tela. O próprio bloco decide se aparece (parâmetro da empresa desligado = devolve null);
// `visivel: false` tira da lista antes de montar.
export interface BlocoDoInicio {
  chave: string;
  conteudo: ReactNode;
  visivel?: boolean;
}

export function Blocos({ lista }: { lista: BlocoDoInicio[] }) {
  return (
    <>
      {lista
        .filter((b) => b.visivel !== false)
        .map((b) => (
          <Fragment key={b.chave}>{b.conteudo}</Fragment>
        ))}
    </>
  );
}
