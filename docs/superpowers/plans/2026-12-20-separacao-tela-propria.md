# Separação em tela própria: plano de construção

> **ESTADO (2026-12-20):** construído, junto na branch `junta` e conferido; não publicado. O que mudou, as medidas e o que falta o dono testar estão no `PLAYBACK_STUDIO_FATOS.md`, e o visual no DESIGN_SYSTEM 2.10.

**Objetivo:** a Separação ganha uma tela dela, no estilo do Logic Pro e na linguagem do palco, com cada instrumento na sua faixa. O palco fica só pro Multitracks. A música separada só entra no repertório quando a pessoa manda.

**Aprovado pelo dono em 2026-12-20**, com o protótipo na mão. Falas dele:
- "Estou sentido que esta tudo no memo lugar esta embolando as coisas, quando abro o multitracks a musica que eu abri no separaçao continua no repertoiro, sao coisas diferetens"
- "Vamos criar um layout igual era antes, cada um em sua faixa, so que melhor, mais novo. E deixar esse layout somente para o multitracks. Deixar o separaçao com a mesma identidade, mas com cara de logic pro. esses programas assim"
- "pode construir a separação no app"

**Fonte do visual e do comportamento:** o protótipo em `~/playback-studio-work/previews/separacao-daw/` (`index.html`, `estilo.css`, `app.js`, imagens em `fotos/`). Vale o que está lá, em todos os tamanhos. Onde este plano disser outra coisa, vale o plano. Pra rodar: `python3 -m http.server 8791 --bind 127.0.0.1 --directory ~/playback-studio-work/previews/separacao-daw`.

**Base:** branch `feat/separacao-tela-propria`, clone `~/playback-studio-work/separacao-tela`, a partir da v1.4.33 com o celular da banda, o ajuste da Biblioteca e o motor MVSEP (que nasce desligado) já juntos. Só commits locais.

## 1. Regras do comportamento

1. **Terminou de separar, abre na tela da Separação.** Abrir pela lista também. Nunca mais no palco, em nenhum tamanho de tela nem no palco Antigo. Some o conceito de "player de reserva": existe uma tela só.
2. **Nada entra no repertório sozinho.** Só pelo botão **LEVAR PRO MULTITRACKS** e a confirmação dele.
3. **Levar:** a janela mostra o que vai ("As 6 faixas, o click e a voz guia entram no repertório que está aberto no Multitracks, com o volume, o pan e o mudo como estão aqui. A separação continua guardada nesta área."), o andamento de verdade faixa por faixa e, no fim, "Pronto, está no repertório" com **CONTINUAR AQUI** e **ABRIR O MULTITRACKS**. Continuar aqui não troca a música atual do palco nem interrompe nada; abrir fecha a Separação e vai pra ela (com a VS tocando, vale a regra P8 de hoje: espera parar).
   - Aproveitar o que existe em `stageHandoff.ts` (baixar uma por vez pro aparelho, tudo ou nada, cancelar, disco cheio, faixa que não existe mais) e o carregamento do App (`pendingSeparation`, `loadAsCurrent`, `loadFiles` com `storedStems`, `onTooBig`). As frases de erro aparecem na janela, com Tentar de novo.
   - Passa a funcionar também onde só há o palco Antigo (celular e tablet), porque as ferramentas não dependem mais da gaveta.
   - **Memória:** nunca segurar a música decodificada duas vezes em aparelho com pouca memória (`memoryClassNow()` de `src/lib/memoryProfile.ts`): soltar os buffers da Separação antes de o palco decodificar e carregar de novo em CONTINUAR AQUI.
   - **As seções marcadas vão junto** (aprovado pelo dono depois do protótipo, em 2026-12-20): as da linha SEÇÕES, sem a contagem nem as dinâmicas, entram como as seções da música no palco, com ou sem a faixa de voz guia. A janela diz quantas vão.
4. **Já está no repertório** (`song.separation.id`): o botão vira **NO REPERTÓRIO** (check em `ps-moss-hi`, tom neutro). Tocar nele oferece ABRIR O MULTITRACKS e, se o click ou a voz guia mudaram aqui desde que ela foi levada, **ATUALIZAR NO MULTITRACKS**, que troca só esses dois canais na música do palco pelo `replaceAppChannel` (a troca atômica de hoje), sem mexer no volume nem no resto. As seções que mudaram aqui vão no mesmo ATUALIZAR, mas só por cima das que tinham ido daqui (ou quando não há nenhuma): o que a pessoa ajustou no EDITAR do palco fica.
5. **Sai do palco:** a gaveta SEPARAÇÃO (`SeparationPanel`, `slots.separation`, `data-stage-drawer-right`), o item Separação do menu FAIXAS, a janela de publicar aberta por ela, o `useStageSeparation` e o anúncio do fim da separação no palco. Fica o item "Minhas separações" do menu FAIXAS, que abre a lista. Código morto sai junto com os testes dele.
6. **Músicas que já estão no repertório continuam** tocando igual, com a ligação `separation` (o Livre conta por ela).
7. **Nada muda** nas regras do Livre (cota do mês, separação de mês anterior contando nas 3 músicas via `noteSongOpened`, tela de limite só com a música parada, Planos que esperam a música parar, anúncio `separation-done` só no Livre, logo depois de separar e parado, embaixo das faixas sem cobrir nada), na cota, no 402, na re-hospedagem no R2 nem na gravação automática (800 ms, e ao sair).

## 2. Nada pode sumir (conferir um por um no fim)

| Hoje | Na tela nova | Onde ficou (conferido em 2026-12-20) |
|---|---|---|
| Carregar áudio, arrastar e soltar, arquivo que não é áudio, escolher 2, 4 ou 6 faixas, andamento, erro com a frase | iguais; o botão é SEPARAR UMA MÚSICA e soltar o arquivo vale na tela da lista inteira | `SeparatorHome.tsx`, `SeparatorOptions.tsx` e `SeparatorProgress.tsx`, com o fluxo e as frases no `SeparatorStudio.tsx` |
| Minhas separações: nome, artista, tom, BPM, nº de faixas, data, abrir, excluir em dois toques, vazio, carregando, contagem | cartões com a miniatura das faixas | `SeparatorHome.tsx` (`SeparationCard`), `SeparationThumb.tsx` e `separatorCopy.ts`; abrir é o cartão inteiro |
| Tocar, pausar, começo, fim, loop, clicar na onda, Espaço (também com ferramenta aberta) | transporte e régua; loop de trecho (ciclo), End vai pro fim | `useDeskTransport.ts`, `TransportButtons.tsx`, `TrackLane.tsx` (clicar na onda), `Ruler.tsx` (ciclo) e `deskKeys.ts`. O fim é só pela tecla End |
| M, S, volume, pan (arrastar, roda, centralizar), baixar por faixa | cabeçalho da faixa | `TrackHeader.tsx`, `VolumeRail.tsx` e `PanDial.tsx`. No celular em pé, baixar fica no painel BAIXAR e o pan não aparece (como antes) |
| Volume geral | com o nível dentro | `VolumeRail` na `StudioBar.tsx`, a partir de 1020 px de largura (como no protótipo) |
| WAV ou MP3, Salvar na nuvem (nome, artista, BPM, tom, capa, global do admin) | painel BAIXAR, com o `CloudSaveForm` de hoje numa janela | `panels/DownloadPanel.tsx`, `panels/CloudDialog.tsx` e `CloudSaveForm.tsx` |
| BPM: digitar, + e −, Tap, 2×, ½×, detectar (pago), frase do resultado | painel BPM E CLICK | `panels/BpmField.tsx` e `panels/ClickPanel.tsx`, com a conta em `useSeparationClick.ts`. A detecção está em todos os planos desde a v1.4.24 |
| Compasso (6 opções), acento no 1, mover o 1, som, subdivisão (1/4, 1/8, 1/16 e Acentos; Saw sem 1/16), gerar, SYNC ±10 ms | idem, com "Ajuste fino" | `panels/ClickPanel.tsx`; o compasso, o "Mover o 1" e o ajuste fino ficam guardados no aparelho (`sepPrefs.ts`) |
| Voz guia (paga): detectar, 43 seções e 22 dinâmicas, tempo digitado, arrastar, tirar, limpar, gerar canal, aviso de pendente | painel VOZ GUIA; as marcações de seção também são a linha SEÇÕES | `panels/GuidePanel.tsx`, `panels/CueRow.tsx` e `SectionRow.tsx`. Arrastar vale pras seções; a dinâmica muda pelo tempo digitado |
| Tom (12 notas) | no visor | `KeyPicker.tsx`, pelo TOM do `DeskDisplay.tsx`. Com o celular deitado o botão não aparece |
| Salvar manual e o aviso de salvo | vira o estado "Salvo" / "Salvando" / "Não salvou, tentar de novo" ao lado do artista; tocar nele grava na hora | `StudioTitle.tsx`, com `useSeparationSave.ts` |
| Tutorial da primeira vez | textos novos (seção 5) | `SEP_TOUR_STEPS` no `SeparatorStudio.tsx` |

## 3. Arquitetura

Lógica pura e testada em `src/lib/separation/`, sem React nem DOM; a tela só mostra.

- `timeline.ts`: a grade (BPM, compasso, primeiro "1" em segundos, deslocamento) e as contas: posição em compasso e tempo (o compasso 2 começa no primeiro "1" cheio; a entrada é o 1), colar no tempo, marcas da régua pro zoom atual, px por segundo do zoom (0 mostra a música inteira, teto 170 px/s), quando a tela vira pra seguir a agulha, trechos das seções a partir das marcações.
- `waveform.ts`: picos (máximo, mínimo e RMS, 100 por segundo, `Int8Array`) calculados em fatias que cedem a vez (padrão de `wavePeaks.ts`), o desenho no canvas só da parte visível e a miniatura da lista.
- `mixEngine.ts`: o motor desta tela, no lugar do WaveSurfer e do `SyncedTrackPlayer`. Um `AudioContext`; todas as faixas com o mesmo `when`; ciclo com `loopStart`/`loopEnd` do próprio nó; trocar mixer, ciclo, click ou voz guia tocando não para a música; faixa que fica pronta no meio entra alinhada; `now()` desconta a latência de saída; nível por faixa e geral; `release()` solta tudo. Esperar o `resume()` antes de agendar (iPhone). Baixar e decodificar **uma faixa por vez**; em aparelho com pouca memória, decodificar numa taxa menor se a conta de `memoryBudget.ts` não fechar. Faixa que falha mostra a frase na faixa dela, com Tentar de novo, e as outras tocam.
- `src/hooks/useSeparationSession.ts`: a separação aberta. Faixas, mixer, marcações, BPM, grade, click, voz guia, baixar, publicar, gravar. Sai do `SeparatorStudio.tsx`, que fica só com o fluxo (lista, opções, andamento, tela, limites, Planos, tour).
- `src/components/separation/studio/`: barra, visor, linha de lentes, área das faixas (um contêiner de rolagem só, cabeçalhos e régua presos por `sticky`), cabeçalho e pista da faixa, régua com ciclo, linha das seções, painel das ferramentas, janela de levar, barra de baixo do celular. Peças do kit (`src/components/ui`) e tokens `ps-*`; o que for novo entra no DESIGN_SYSTEM.
- `wavesurfer.js` sai do `package.json` se ninguém mais usar (conferir que o lockfile só perde ele).

**Decisões técnicas fechadas**
- **Volume:** a curva do palco (`faderScale.ts`: 0 dB em três quartos, +6 dB no topo, dois cliques voltam a 0 dB). Gravado em `state.volume` como ganho linear, o mesmo que o palco lê.
- **Cor da faixa:** a da família (`FAMILY_COLOR` por `channelFamily`), a mesma do palco, com uma exceção: "Outros" usa `#ec4899`, a cor que ela já tem no Separador, porque o cinza parece faixa calada. Faixa calada: cinza.
- **Ordem:** Click, Voz guia e depois a ordem do palco (`sortChannelsByDefault`).
- **Nomes na tela:** Voz, Bateria, Baixo, Guitarra, Piano, Outros, Instrumental. Os nomes gravados antigos ("Vocais", "Piano/TeCL", "Outros/Fx") aparecem com o nome novo sem regravar a separação; `channelFamily` e o que vai pro palco continuam reconhecendo.
- **Régua:** em compassos quando há grade boa (`separatorGridUsable`) ou BPM confirmado pela pessoa; senão em tempo (0:10, 0:20), com a POSIÇÃO do visor em traço. Plano com detecção mede sozinho quando a bateria termina de decodificar (com BPM gravado diferente de 120, mede perto dele); o cálculo nunca trava a tela. Livre não mede sozinho.
- **Guardar o que hoje se perde ao reabrir:** compasso, mover o 1 e ajuste fino, por separação, no `localStorage` do aparelho.
- **Miniatura:** `thumb?` opcional em cada `SavedStem` (uns 120 valores em base64, o jsonb aceita sem migração), calculada na primeira abertura; sem ela o cartão mostra só as tiras coloridas, sem onda inventada.
- **Atalhos:** Espaço, Enter e Home (começo), End, C (loop), K (click), M, S, setas (faixa e compasso), + e −, Z, Esc. Nunca com o foco em campo de texto; a roda com Ctrl ou Cmd e a pinça dão zoom.
- **"LEVAR PRO MULTITRACKS" e "O click nasce..."**: os textos do protótipo valem.

## 4. Ordem do trabalho (cada passo com teste antes do código e um commit)

1. `timeline.ts`. 2. `waveform.ts`. 3. `mixEngine.ts` com um `AudioContext` de mentira nos testes. 4. `useSeparationSession.ts`, movendo a lógica do `SeparatorStudio.tsx` com os testes de hoje de pé. 5. A tela no tamanho de computador. 6. Painéis. 7. Tablet, celular em pé e deitado. 8. Lista com miniaturas. 9. Levar, atualizar e abrir o Multitracks, no App. 10. Tirar a gaveta do palco e o código morto. 11. Tour, textos, FATOS, DESIGN_SYSTEM. 12. Conferência final.

## 5. Textos que mudam

- Tour: "A IA separa a música em alguns minutos e ela abre na tela da Separação, com cada instrumento na sua faixa." e "Tudo que você separa fica salvo aqui. Reabra quando quiser. Pra tocar no culto, use LEVAR PRO MULTITRACKS."
- Procurar toda frase que diga que a separação abre no palco ou fale do painel SEPARAÇÃO.
- Português do Brasil com acentos, sem travessão, "faixas" e "multitracks", nunca "stems" em texto de tela.

## 6. Conferência final

- Testes das áreas tocadas (`src/lib/separation`, `src/components/separator`, `src/components/separation`, `src/hooks`, `src/components/stage`, `src/appWiring.test.ts`), `npx tsc -b`, `npm run typecheck` sem erro novo (há 8 antigos nos testes), eslint sem erro novo, `npm run build`, `node scripts/verify-layout/run.mjs`.
- Medir a tela nova com as regras do `verify-layout` (texto cortado, alvo de 44 px com a exceção do M e S, rolagem de lado) em 1440x900, 1280x720, 1024x768, 820x1180, 390x844, 360x640, 320x568 e 844x390, com 6, 8 e 4 faixas, nome comprido, painel aberto e música em 6/8.
- No Chrome, com áudio de verdade (os arquivos do protótipo): tocar, ciclo, mudo e solo, zoom, gerar click tocando, gerar voz guia, baixar WAV, levar (com o App real ou simulado), sem erro no console; e uma música de 5 minutos com 6 faixas, anotando a memória e o tempo até tocar.
- A tabela da seção 2 conferida linha por linha, dizendo onde ficou cada função.
- Imagens pra aprovação em `~/playback-studio-work/previews/separacao-app/`.

## 7. Divisão em partes (2026-12-20)

Os passos 1 a 3 estão prontos e revisados (`src/lib/separation/`: `timeline`, `waveform`, `analysis`, `mixEngine`, `trackLoader`, `tracks`, `sepPrefs`). O código do passo 4 também (`src/hooks/useSeparationSession.ts` e `src/hooks/separation/`), faltando os testes. O resto anda em quatro partes ao mesmo tempo, cada uma no clone dela, e se encontra nos tipos de `src/components/separation/studio/contracts.ts`. **Ninguém muda um contrato sozinho:** se precisar, anota no relatório e segue com o menor desvio.

| Parte | Clone | Dona de | Não mexe em |
|---|---|---|---|
| A, sessão | `separacao-tela` | testes de `src/hooks/separation/**` e `src/hooks/useSeparationSession.ts` (e o conserto do que eles acharem) | `src/components/**`, `src/App.tsx` |
| B, mesa | `separacao-ui` | `src/components/separation/studio/**`, menos as peças da C: barra, visor, lentes, área das faixas, régua, ciclo, seções, barra do celular, teclado, todos os tamanhos | hooks, `src/App.tsx`, `SeparatorStudio.tsx` |
| C, painéis | `separacao-paineis` | `studio/ToolPanel.tsx`, `studio/panels/**` (BAIXAR, VOZ GUIA, BPM E CLICK, janela de salvar na nuvem), `studio/SendDialog.tsx`, `studio/KeyPicker.tsx`, `toolsCopy.ts` | hooks, o resto do `studio/`, `src/App.tsx` |
| D, app | `separacao-palco` | `SeparatorStudio.tsx` só com o fluxo, montando `SeparationStudio`; `src/components/separator/**` (lista com miniaturas, opções, andamento); a `StageLink` no `src/App.tsx`; `stageHandoff.ts`; tirar a gaveta do palco e o código morto | `studio/**` (usa o lugar que já existe), hooks da sessão |

Depois da junção: passos 11 e 12 (tour, FATOS, DESIGN_SYSTEM e a conferência final). Até lá ninguém edita `PLAYBACK_STUDIO_FATOS.md` nem `DESIGN_SYSTEM.md`: cada parte devolve no relatório o que precisa entrar neles.
