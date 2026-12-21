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
2. No endereço de Preview, separar uma música em 6 faixas, outra em 4 e outra em 2 (a de 2 nunca foi testada de ponta a ponta; pede conta paga ou de admin). Conferir: as faixas tocam, abrem no palco depois de recarregar a página e o WAV baixado abre num programa de gravação.
3. Testar a reserva: pôr uma chave errada no Preview e separar de novo. Tem que funcionar pelo Replicate, e o log mostra "MVSEP nao separou, segue no Replicate".
4. Em `/admin`, Custos de IA: o trabalho aparece como `bs-roformer-sw` ou `sc-former`, com custo perto de US$ 0,075 pra 5 minutos.
5. Repetir as duas variáveis em **Production** e publicar.

## Desligar

Apagar `SEPARATION_ENGINE` em Production e publicar de novo. O Replicate volta na hora, e o que já estava separando na MVSEP termina. A `MVSEP_API_TOKEN` fica por mais um dia, porque sem ela o servidor não busca as faixas prontas.

## Custo

| | MVSEP | Replicate hoje (medido) |
|---|---|---|
| Por separação | cerca de R$ 0,43 (música de 5 minutos) | R$ 0,28 em média |
| Pro usando as 50 do mês | cerca de R$ 21 | cerca de R$ 14 |
| Studio usando as 150 | cerca de R$ 64 | cerca de R$ 42 |

Dólar a R$ 5,68. O do Replicate saiu de Custos de IA em 2026-12-20: 22 separações de 6 faixas, R$ 6,15, com 3 min 48 s de processamento em média. A estimativa antiga (US$ 0,012, da página do modelo) estava errada pra menos.

## Teste de ponta a ponta no Preview (2026-12-20)

Gravação "Not Alone" (Fredy V, CC-BY 4.0), 60 segundos, com os canais originais como gabarito. Nota em dB de SDR, maior é melhor.

| Canal | Motor atual (6 faixas) | BS Roformer SW (6) | SC-Former (4) |
|---|---|---|---|
| Voz | 9,1 | 14,1 | 14,2 |
| Bateria | 10,4 | 12,5 | 12,7 |
| Baixo | 13,0 | 15,2 | 16,3 |
| Guitarra | 2,5 | 7,2 | |
| Piano | 0,8 | 8,8 | |
| Outros | 0,9 | 8,1 | 10,6 |
| Média | 6,1 | 11,0 | 13,5 |

A gravação é pública: pode ter entrado no treino de algum dos modelos. "Outros" em 4 faixas inclui guitarra e piano.

- Tempo, do pedido às faixas no R2: 45 s em 6 faixas, 40 s em 4.
- A reserva funcionou duas vezes sem querer, antes das correções do código do trabalho: o Replicate assumiu e o usuário só veria a separação demorar mais.
- "Baixar em WAV" conferido: WAV de 16 bits, 44,1 kHz.
- Custo no admin: R$ 0,09 por minuto de música, nos dois modelos.
