/**
 * Telefone para abrir o WhatsApp e o discador (DadosCadastraisLoja e "Falar com o vendedor" da
 * autorização, docs/192). Funções puras.
 */

/** Número no formato do wa.me (55 + DDD + número); null = não dá para abrir o WhatsApp. */
export function paraWhatsapp(telefone: string): string | null {
  const digitos = telefone.replace(/\D/g, '');
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) return digitos;
  return null;
}

/** Número para o `tel:`; null = poucos dígitos para ligar. */
export function paraDiscar(telefone: string): string | null {
  const numero = telefone.replace(/[^\d+]/g, '');
  return numero.replace(/\D/g, '').length >= 8 ? numero : null;
}
