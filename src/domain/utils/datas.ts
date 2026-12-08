const MS_POR_DIA = 86_400_000;

/**
 * Calcula quantos dias de calendário locais se passaram desde a abertura da comanda.
 * Usa Date.UTC sobre ano/mês/dia locais para evitar distorções de horário de verão (DST).
 * Mesmo dia = 0; dia seguinte = 1; assim por diante.
 */
export function calcularDiasEmAtraso(
  dataAbertura: Date,
  dataReferencia: Date = new Date()
): number {
  if (Number.isNaN(dataAbertura.getTime()) || Number.isNaN(dataReferencia.getTime())) {
    return 0;
  }

  const aberturaDia = Date.UTC(
    dataAbertura.getFullYear(),
    dataAbertura.getMonth(),
    dataAbertura.getDate()
  );
  const referenciaDia = Date.UTC(
    dataReferencia.getFullYear(),
    dataReferencia.getMonth(),
    dataReferencia.getDate()
  );

  const diferencaDias = Math.round((referenciaDia - aberturaDia) / MS_POR_DIA);
  return Math.max(0, diferencaDias);
}

export function formatarDataCurta(data: Date): string {
  if (Number.isNaN(data.getTime())) return '';
  const dia = String(data.getDate()).padStart(2, '0');
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  return `${dia}/${mes}`;
}
