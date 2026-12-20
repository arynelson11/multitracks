# Ligar o motor de separação MVSEP

O código está pronto e desligado. Publicar não muda nada; quem liga é a configuração da Vercel. O que mudou e por quê está no `PLAYBACK_STUDIO_FATOS.md`, entrada de 2026-12-20.

## Antes de ligar (dono)

1. **Confirmação por escrito da MVSEP** de que a API pode ser o motor de um produto pago. Os termos liberam o uso comercial dos resultados, mas não falam desse caso.
2. **Créditos:** pacote de US$ 30 (2.000 minutos de música, perto de 400 músicas de 5 minutos). Na conta, ligar "enable premium usage" e o aviso de crédito baixo. Sem crédito, a conta roda um trabalho por vez e o resto cai no Replicate. O teste em Preview não precisa de crédito: a conta grátis já tem acesso limitado à API. Comprar só depois que ele passar. Os créditos não vencem.
3. **Chave da API:** gerar uma nova na página da API. As chaves antigas vazaram na invasão de outubro de 2026.
4. **Política de privacidade:** `docs/legal-rascunho/privacidade.html` cita só o Replicate. Incluir a MVSEP (servidores na Alemanha e em Singapura, arquivos apagados em poucos dias).
5. **Limpeza do R2:** conferir se a pasta `temp/` tem regra de apagar sozinha. A cópia neutra fica em `temp/sep/`.

## Ligar

1. Na Vercel, só em **Preview**: `MVSEP_API_TOKEN` (marcar como Sensitive) e `SEPARATION_ENGINE=mvsep`. O dono cola a chave; agente não digita chave.
2. No endereço de Preview, separar uma música em 6 faixas e outra em 4. Conferir: as faixas tocam, abrem no palco depois de recarregar a página e o WAV baixado abre num programa de gravação.
3. Testar a reserva: pôr uma chave errada no Preview e separar de novo. Tem que funcionar pelo Replicate, e o log mostra "MVSEP nao separou, segue no Replicate".
4. Em `/admin`, Custos de IA: o trabalho aparece como `bs-roformer-sw` ou `sc-former`, com custo perto de US$ 0,075 pra 5 minutos.
5. Repetir as duas variáveis em **Production** e publicar.

## Desligar

Apagar `SEPARATION_ENGINE` em Production e publicar de novo. O Replicate volta na hora, e o que já estava separando na MVSEP termina. A `MVSEP_API_TOKEN` fica por mais um dia, porque sem ela o servidor não busca as faixas prontas.

## Custo

| | MVSEP | Replicate hoje |
|---|---|---|
| Música de 5 minutos | US$ 0,075 | cerca de US$ 0,012 |
| Pro usando as 50 do mês | cerca de R$ 21 | cerca de R$ 3,40 |
| Studio usando as 150 | cerca de R$ 64 | cerca de R$ 10 |

Dólar a R$ 5,68. O do Replicate é a média que a página do modelo mostra.
