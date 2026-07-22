const { formatarDataBR } = require('../shared/utils');

const ICONES = { urgente: '🔴', negativo: '🟠', neutro: '⚪', positivo: '🟢' };
const ORDEM_PRIORIDADE = { alta: 0, media: 1, baixa: 2 };

function ordenar(resumos) {
  return [...resumos].sort(
    (a, b) =>
      (ORDEM_PRIORIDADE[a.prioridade] ?? 2) - (ORDEM_PRIORIDADE[b.prioridade] ?? 2) ||
      (b.qtdMensagens || 0) - (a.qtdMensagens || 0),
  );
}

function titulo({ periodo, dataInicio, dataFim }) {
  return periodo === 'diario'
    ? `Resumo do dia ${formatarDataBR(dataInicio)}`
    : `Resumo da semana ${formatarDataBR(dataInicio)} a ${formatarDataBR(dataFim)}`;
}

function montarAssunto(dados) {
  return `${titulo(dados)} - ${dados.resumos.length} conversa(s)`;
}

function escapar(texto) {
  return String(texto ?? '').replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/** Versao texto para o WhatsApp */
function montarTexto(dados) {
  const lista = ordenar(dados.resumos);
  const pendenciasTotais = lista.reduce((soma, r) => soma + (r.pendencias?.length || 0), 0);

  const partes = [
    `*${titulo(dados)}*`,
    `${lista.length} conversa(s) - ${pendenciasTotais} pendencia(s)`,
    '',
  ];

  for (const r of lista) {
    partes.push(`${ICONES[r.sentimento] || '⚪'} *${r.nomeContato}* (${r.qtdMensagens} msgs)`);
    partes.push(r.resumo);
    if (r.pendencias?.length) {
      partes.push(...r.pendencias.map((p) => `  - ${p}`));
    }
    partes.push('');
  }

  partes.push(`_Custo de IA nesta execucao: US$ ${dados.custo.toFixed(4)}_`);
  return partes.join('\n');
}

/** Versao HTML para o e-mail */
function montarHtml(dados) {
  const lista = ordenar(dados.resumos);

  const cards = lista
    .map(
      (r) => `
    <div style="border:1px solid #e5e7eb;border-left:4px solid #7c3aed;border-radius:8px;padding:16px;margin-bottom:12px;">
      <div style="font-weight:600;font-size:15px;color:#111827;">
        ${ICONES[r.sentimento] || '⚪'} ${escapar(r.nomeContato)}
        <span style="font-weight:400;color:#6b7280;font-size:13px;">&middot; ${r.qtdMensagens} mensagens</span>
      </div>
      <p style="margin:8px 0 0;color:#374151;font-size:14px;line-height:1.6;">${escapar(r.resumo)}</p>
      ${
        r.pendencias?.length
          ? `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed #e5e7eb;">
               <div style="font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:#7c3aed;font-weight:600;">Pendencias</div>
               <ul style="margin:6px 0 0;padding-left:18px;color:#374151;font-size:13px;">
                 ${r.pendencias.map((p) => `<li>${escapar(p)}</li>`).join('')}
               </ul>
             </div>`
          : ''
      }
    </div>`,
    )
    .join('');

  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f9fafb;padding:24px;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">
      <div style="background:#7c3aed;padding:20px 24px;color:#ffffff;">
        <h1 style="margin:0;font-size:18px;">${escapar(titulo(dados))}</h1>
        <p style="margin:4px 0 0;opacity:.85;font-size:13px;">${lista.length} conversa(s) resumida(s)</p>
      </div>
      <div style="padding:20px 24px;">${cards}</div>
      <div style="padding:12px 24px;background:#f3f4f6;color:#6b7280;font-size:12px;">
        Custo de IA nesta execucao: US$ ${dados.custo.toFixed(4)}
      </div>
    </div>
  </div>`;
}

module.exports = { montarTexto, montarHtml, montarAssunto };
