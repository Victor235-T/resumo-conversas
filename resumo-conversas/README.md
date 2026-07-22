# Resumo de Conversas

Grava as mensagens recebidas no WhatsApp (Z-API) no Supabase e envia um relatorio
diario ou semanal, resumido por pessoa com IA, para o seu numero e/ou e-mail.

## Estrutura

```
resumo-conversas/
├── Dockerfile
├── package.json
├── .env.example
├── sql/schema.sql            # rodar no SQL Editor do Supabase
└── src/
    ├── index.js              # orquestrador (API + worker)
    ├── server.js             # webhook Z-API + disparo manual
    ├── worker.js             # crons diario/semanal
    ├── config.js
    ├── db.js
    ├── shared/
    │   ├── logger.js
    │   └── utils.js          # datas, filtros de ruido, truncamento
    └── services/
        ├── ingestao.service.js    # normaliza e grava mensagens
        ├── openai.service.js      # chamada com retry + contagem de tokens
        ├── resumo.service.js      # regras de economia + geracao dos resumos
        ├── relatorio.service.js   # texto (WhatsApp) e HTML (e-mail)
        ├── whatsapp.service.js    # envio via Z-API
        └── email.service.js       # envio via SMTP
```

## Passo a passo

1. **Supabase** - SQL Editor - cole `sql/schema.sql` e execute.
   Copie a connection string do *pooler* (porta 6543) para `DATABASE_URL`.

2. **Deploy** (EasyPanel/Railway) - build pelo Dockerfile, preencha as variaveis
   listadas em `.env.example`.

3. **Z-API** - painel da instancia - webhook "Ao receber":
   `https://SEU-HOST/webhook/zapi/SEU_WEBHOOK_TOKEN`

4. **Teste** apos um dia de mensagens gravadas:
   ```bash
   curl -X POST "https://SEU-HOST/admin/executar/diario" \
        -H "x-admin-token: SEU_ADMIN_TOKEN"
   ```
   Reprocessar um dia especifico: `?data=2026-07-21`
   Semanal (7 dias terminando na data): `/admin/executar/semanal?data=2026-07-21`

## Como o custo e controlado

| Mecanismo | Onde | Efeito |
|---|---|---|
| Pula conversas com menos de `MIN_MENSAGENS` ou sem mensagem recebida | `prepararTranscricao` | corta ~40% das chamadas |
| Remove ruido ("ok", "blz", emojis soltos) | `ehRuido` | ~20% menos tokens |
| Trunca em `MAX_TOKENS_CONVERSA` mantendo inicio + fim | `truncarTranscricao` | teto por conversa |
| Semanal resume os diarios, nao as mensagens | `executarSemanal` | ~90% no relatorio semanal |
| Contato com um unico dia reaproveita o resumo diario | `executarSemanal` | zero chamadas |
| `MAX_CONVERSAS_POR_EXECUCAO` | `executarDiario` | teto duro de gasto |

Auditoria de custo real:

```sql
select date_trunc('month', criado_em) as mes,
       sum(custo_estimado) as custo_usd,
       sum(chamadas_ia) as chamadas
  from resumo_execucoes
 group by 1 order by 1 desc;
```

## Variaveis principais

| Variavel | Padrao | Descricao |
|---|---|---|
| `START_MODE` | `all` | `all`, `api` ou `worker` (para separar em 2 servicos) |
| `CANAIS` | `whatsapp` | `whatsapp`, `email` ou ambos separados por virgula |
| `CRON_DIARIO` | `30 23 * * *` | fuso `America/Bahia` |
| `CRON_SEMANAL` | `45 23 * * 0` | domingo a noite |
| `MIN_MENSAGENS` | `4` | minimo para valer uma chamada de IA |
| `MAX_TOKENS_CONVERSA` | `3000` | teto de contexto por contato |
| `INCLUIR_GRUPOS` | `false` | grupos ficam de fora por padrao |
| `CONCORRENCIA_IA` | `3` | chamadas simultaneas a OpenAI |

## Observacoes

- Audios entram no contexto como `[audio]`. Transcricao via Whisper custa ~10x o
  resumo em texto e ficou de fora de proposito.
- A Batch API da OpenAI daria 50% de desconto, mas exige upload de arquivo +
  polling e o relatorio so sairia na manha seguinte.
- As mensagens brutas podem ser limpas apos 90 dias (ver final do `schema.sql`).
  Os resumos sao pequenos e ficam para sempre.
