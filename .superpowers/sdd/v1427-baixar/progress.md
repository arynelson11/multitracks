# v1.4.27: o baixar da Biblioteca no celular e no iPad, e os 3 Minor da revisão da v1.4.26

Worktree `/Users/macbookpro/playback-studio-work/v1427`, branch `fix/v1427-baixar`, a partir da tag v1.4.26 (e45cfae).
Roteiro: `~/playback-studio-work/parte3-faixas/v1427-brief.md`. Uma linha por item: commit, RED e GREEN.

| Item | Status | Commit | RED / GREEN |
|------|--------|--------|-------------|
| 1. Fila contínua | feito | 79763f8 | RED 2 (a 5ª não começava antes do lote: "expected 4 to be 5"; a falha não parava as outras: tempo esgotado); GREEN useCloudLibrary 10 + frases 6, stemDownload 4 |
| 2. Prazo e nova tentativa | feito | e0863e6 | RED 10 (fetchStemOnce, downloadStem, isRetryableStatus e as constantes não existiam); GREEN stemDownload 14, useCloudLibrary 10, frases 6 |
| 3. Cada faixa no aparelho | feito | c76763c | RED offlineCache 11 (funções do parcial não existiam), libraryDownload (módulo ausente), a limpeza ao abrir ("expected to be called 1 times, but got 0"); GREEN 92 nos 9 arquivos da Biblioteca |
| 4. Tela acesa | feito | cfaf7a3 | RED 3 no LibraryModal (sem a frase no toque, sem o pedido da trava, sem soltar no Cancelar e na falha) + o hook ausente; GREEN useScreenAwake 5, Biblioteca 68; verificador `biblioteca` 5/5 |
| 5. Frase sem piscar | feito | fd80d2b | RED no hook ("expected 20 to be less than or equal to 2": 20 trocas em 100 ms) + módulo ausente; GREEN phraseThrottle 4, Biblioteca 68 (o teste antigo do "Guardando" passou a esperar o '' em até 250 ms) |
| 6. Preparando e ADICIONADA no fim | feito | 577628e | RED 10 (estado preparing, vista, onProgress do loadFiles, ligação do App e 6 da Biblioteca); GREEN 186 (Biblioteca, App, motor); verificador `biblioteca` e `biblioteca-editar` 10/10 |
| 7. Restauração em fila | feito | b4d17b2 | RED 2 ("expected 6 to be 3" no computador e "expected 6 to be 1" no toque); GREEN persistence 54, motor inteiro 206 |
| 8. A música que derrubou a página | feito | ed40edb | RED 5 no motor e no esquema ("expected undefined to be true" na marca, "[ 'qb', 's2', 'bb' ]" restaurando as marcadas) + módulo ausente + a ligação do App (provada tirando a frase); GREEN 300 (motor, esquema, regra, App); verificador `aviso-nao-abriu` 10/10 |
| 9. Planos que não somem no Separador | feito | 76b6123 | RED 3 ("expected not to be called at all, but actually been called 1 times" nas duas telas de espera e no Separador que fecha); GREEN Separador 71 |
| 10. Teste da Analisando Frequências | feito | 7aafca4 | sem RED de comportamento (o app já fazia certo; o Minor era o teste): prova por mutação, com `hidePlansOffer = isLivre` o antigo passa e o novo "parado" falha, com `= false` o antigo passa e o novo "tocando atrás" falha; GREEN 43 |
| 11. Foco do botão que desliga | feito | c37ba3c | RED 3 (o foco ficava no botão desligado ou caía no body: Assinar Agora, Confirmar troca, Excluir); GREEN 109 (Planos, Biblioteca, PricingModal, Configurações) |

## Decisões
- Item 1/2/3: o miolo saiu do hook pra `src/lib/stemDownload.ts` (fila e pedido da faixa) e `src/lib/libraryDownload.ts` (o baixar direto pro aparelho), pra testar sem React. Custo se errado: nenhum pra quem usa.
- Item 2: o prazo de 30 s também vale esperando a resposta do servidor (o roteiro diz "30 s sem chegar nenhum byte"); o pedido e a leitura correm contra o abort, pra nunca ficar preso num corpo que não escuta o sinal. Custo se errado: servidor que leva mais de 30 s pra responder ganha nova tentativa.
- Item 2: o número de MB de cada faixa é o maior já mostrado (fica parado na nova tentativa até ela passar). Custo se errado: nenhum.
- Item 3: o registro parcial fica em `playback-studio:song-partial:<id>`, fora do prefixo das músicas, pra o `getCachedSongIds` nunca contar uma música pela metade. O registro guarda a lista inteira (id e nome na ordem do fetchStems) e a data do começo; a faixa conta como gravada pelo arquivo com conteúdo na posição, e o começo apaga os arquivos da música que não servem antes de gravar o registro novo (nunca um registro com id certa apontando pra arquivo de outra faixa). Com o índice da música no aparelho, nada é apagado.
- Item 3: as faixas reaproveitadas contam no "(N de M)" e nos MB desde o começo. Custo se errado: o número começa alto no IMPORTAR que retoma.
- Item 3: a capa usa o mesmo prazo de 30 s e para no Cancelar (antes não tinha prazo e podia segurar o "Guardando no aparelho..." pra sempre); o Cancelar no meio do guardar tira a música do aparelho (antes ele era ignorado ali e a música abria assim mesmo). O roteiro não falava da capa; é o mesmo pedido, sem regra nova.
- Item 3: no caminho da memória (disco cheio), as faixas gravadas são lidas de volta pra memória (os bytes) antes de o parcial sair, pra não depender de um Blob do IndexedDB depois de apagado (o WebKit já falhou nisso).
- Item 4: a frase da tela acesa só no toque (`(pointer: coarse)`, o mesmo teste do motor, agora em `src/lib/touchDevice.ts`) e numa linha própria embaixo do andamento, em `mut` (instrução, não alerta). "Pedindo" não mostra a frase (só a falha ou a falta da trava). Custo se errado: no iPad com mouse a frase não aparece.
- Item 6: com falso, quem volta é o IMPORTAR ou o ABRIR conforme a música ficou no aparelho (a do aparelho que não abre mostra ABRIR). O "preparando" é um estado novo da linha (`preparing`), com o giro e a frase, sem o Cancelar (a decodificação não para no meio). O `onProgress` vai como 10º argumento do `onDownload` (a id da música continua no 9º).
- Item 8: a frase fica no `Toast` âmbar (o lugar dos avisos de frase inteira do palco, o mesmo da separação que não abriu), fora do ramo do palco novo pra valer também no antigo (o do celular), 8 s (a frase é mais longa que a da separação, de 6 s). Com mais de uma música marcada: uma frase por música e o conselho uma vez no fim (o roteiro só dava a de uma). Com duas abas abertas, a restauração de uma pode tirar a música que a outra ainda está abrindo (o repertório já era de quem grava por último).
- Item 9: a entrega guardada fica num ref (não em estado, pela regra do compilador de não dar setState dentro de efeito) e sai no efeito do `isPricingOpen`; o Voltar, outra entrega e o Separador fechando antes tiram as faixas dela do aparelho, como as outras saídas da "Abrindo no palco".
- Item 10: deu pra montar o Livre de verdade sem inventar nada (plano free, sem admin, a opção de 4 faixas que o Livre tem; o mock do supabase ganhou `supabase: null` pra o contador do mês ler nulo). O teste antigo virou dois: parado (falso) e com o palco tocando atrás e na pré-contagem (verdadeiro). Não precisou renomear.
- Item 11: no "Assinar Agora" o foco vai pra janela só quando o clique leva ao pagamento (quem não paga ainda); quem já paga abre a confirmação, e o Confirmar troca põe o foco na janela dos Planos antes de a de cima fechar (senão ele voltaria pro botão já desligado). Na lixeira, o mesmo vale pro Tirar deste aparelho (é o mesmo botão).
- Item 3: a limpeza dos 7 dias roda quando a Biblioteca abre (`sweepOldPartials` do hook, chamado pelo LibraryModal no mesmo efeito do `refreshSongs`).

## Conferido a pedido do coordenador (item 3, disco cheio)
- O caminho da memória (`notKept`) passa pelo `loadFiles` com as faixas na mão: sem o índice no aparelho, o `cacheSrcId` é nulo e a cópia própria de cada faixa (`fileKey`) é gravada antes de decodificar (useAudioEngine.ts, o `undo` montado antes da gravação e o desfazer no catch). Se essa gravação falha, o motor desfaz e a exceção sobe; o App devolve falso e a Biblioteca mostra "A música não abriu neste aparelho. Tente de novo." (item 6). Nenhum caminho novo abre música sem nada gravado. Teste novo no motor: "faixas na memória: a cópia própria vem antes de decodificar; sem ela, a música não entra e nada fica" (passa no código de antes também: prova a regra, não é RED).

## Portão (uma vez, com caffeinate -i; logs no scratchpad da sessão)
- vitest: 211 arquivos, 4689 testes, código 0, sem "Errors" (carga 6,96 antes e 9,71 depois). A primeira rodada (carga 2,90 a 10,24) deu 16 falhas e 1 erro solto em 3 arquivos que montam o App com o motor simulado (`blockedGate`, `AdminEntryButton`, `useAuth`): o mock não tinha o `unfinishedSongs` novo. Corrigido em f090c82 e a suíte inteira rodou de novo.
- `npx tsc -b`: 0. `npm run typecheck`: os mesmos 7 erros antigos (MetronomeModal.auto.test 1, useAudioEngine.grid.test 1, useAudioEngine.transition.test 5).
- eslint nos 43 arquivos tocados: nenhum erro novo (App 6, SeparatorStudio 7, useAudioEngine 1 e supabase 5, os mesmos da v1.4.26; os arquivos novos sem erro).
- `DESKTOP=1 npx vite build`: ok (o aviso "Unknown output options: codeSplitting" já aparecia no portão da manutenção).
- `node scripts/verify-lan/run.mjs --no-build`: ok, a tela da banda abre pela rede local, sem erro solto.
- `node scripts/verify-layout/run.mjs`: 466 combinações, 464 ok na rodada inteira (carga 4,47 antes e 10,80 depois); as 2 sem resposta em 40 s (`normal` 1920x1080 e `letra-fora` 1280x800, que esta rodada não mexe) passaram sozinhas (carga 7,71). Biblioteca, Planos e `aviso-nao-abriu` todos ok.
- Travessão: 0 no `git diff v1.4.26...HEAD` e 0 nas mensagens.

## Onda de correção (roteiro `v1427-fix-brief.md`, revisões `review-v1427-baixar.md` e `review-v1427-motor.md`, commits com [v1427-fix], a partir de 84dfc8f)

| Item | Commit | RED / GREEN |
|------|--------|-------------|
| 1. Fila de carregamento depois da restauração (motor I1, M4) | fef8a25 | RED 4: a música aberta no meio da restauração sumia do palco ("expected [ 'Música p', 'Música q' ]"), 2 decodificações juntas no toque ("expected 2 to be 1"), o metrônomo sumia, e o segundo carregamento apagava o primeiro ("expected [] to deeply equal [ 'A' ]"); GREEN motor 215, separação e App 348 |
| 2. O save que tira a marca é esperado (motor M2) | 91da29a | RED 2: o loadFiles devolvia antes do save ("expected true to be false") e a escrita falhando deixava rejeição solta, sem console.error; GREEN motor 215 |
| 3. Duas abas como limite conhecido (motor M3) | babfa12 | só FATOS |
| 4. O teste do palco tocando atrás (motor M5) | 5cc04cd | sem RED de comportamento; prova por mutação: com `hidePlansOffer = isLivre` os dois casos falham, com `= false` o "tocando atrás" falha; GREEN Separador 28 |
| 5. iPhone e iPad pela tela de início (baixar M1) | 7c57ebd | RED 1 ("expected 'Baixando...' to contain 'Deixe a tela acesa até terminar.'" com a trava concedida); GREEN 58 (Biblioteca, instalar, download) |
| 6. A trava solta com a tela à vista (baixar M2) | fb9f409 | RED 2 ("expected 'held' to be 'missing'"; a trava `released` não era pedida de novo); GREEN 26 |
| 7. O relógio que não volta (baixar M3) | 3605478 | RED 1 (com a hora 60 s pra trás, "expected [ 'Baixando 1' ]": a frase congelava); GREEN 33 |
| 8. A limpeza e a música baixando agora (baixar M4) | 3dfc800 | RED 2 (a corrida apagava a faixa do baixar novo: "A faixa Faixa a.mp3 não está mais no aparelho."; a limpeza no meio apagava o parcial em andamento); GREEN 49 |
| 9. A falha do aparelho não culpa a internet (baixar M5) | d590be5 | RED 2 (o módulo sem o erro próprio; a frase "Não deu pra baixar a música..." no lugar de "A música não abriu neste aparelho. Tente de novo."); GREEN 40 |
| 10. Prazo na gravação e o Cancelar sem o disco (baixar M6) | de468bd | RED 2 (o Cancelar preso esperando a gravação parada; a constante do prazo ausente, e a fila não terminava); GREEN 55 |
| 11. O teste do Excluir diz o que prova (baixar M7) | 05485a9 | teste renomeado, comentário e DESIGN_SYSTEM; GREEN 19 |
| 12. Os textos (baixar M8) | 9d83d2e | só FATOS e o comentário do libraryDownload |
| 13. A lista das faixas que falha pela rede | 3927672 | RED 6 (o fetchStems devolvia "[]" em vez de lançar; o withRetries ausente; a lista não repetia: "expected to be called 2 times, but got 1 times"); GREEN 171 |
| 14. A lixeira some enquanto baixa ou prepara | 14f3ecb | RED 2 (a lixeira continuava na linha baixando e preparando); GREEN 70 |
| 15. Sem o DataTransfer no App | 0e2dcd4 | RED 1 (a ligação ainda tinha o `new DataTransfer()`); GREEN 85 |
| 16. Os testes que faltavam do Cancelar | 1c2def6 | testes que faltavam (passam no código de antes); prova por mutação: sem o `removeCachedSong` depois do índice falha um, sem o apagar do parcial no Cancelar falha o outro. Feito antes do item 10, pra guardar a ordem "apaga depois de gravar" quando o Cancelar mudou |

### Decisões da onda
- Item 1: a fila (`enqueueLoad`) e a promessa da restauração (`restoringRef`) ficam no motor; cada carregamento roda com a versão mais nova da função (um ref atualizado a cada renderização), porque ele pode sair da fila muito depois de ter entrado. O metrônomo infinito passou a montar sobre o `playlistRef.current` (usava o `playlist` da renderização, velho depois da restauração) e o nome padrão "Música N" conta pelo ref. A falha de um carregamento não segura os próximos. Ficam fora da fila o .zip (que recarrega a página) e as mudanças de canal (`addChannelToActiveSong`, `replaceAppChannel`).
- Item 2: o save sai no mesmo lugar de antes (logo depois de a música entrar, na mesma ordem das gravações) com o `.catch` preso na hora, e é esperado antes do `return true`.
- Item 4: depois do "Ver os planos", o teste faz o `h.livre.limit` voltar a nulo (como o `closeLimit` de verdade) antes de dar rerender com o palco tocando; confere também a volta pro parado.
- Item 5: as duas funções foram pra `src/lib/installPlatform.ts` sem mudar uma linha; o `usePWAInstall` e o `DownloadPage` importam de lá (sem reexportar). A Biblioteca só pergunta delas depois do `isTouchDevice()` (que já confere o `matchMedia`) e com a trava pedida.
- Item 8: a marca é um contador em memória (`holdPartialSong` no `offlineCache`); a limpeza confere antes de ler o registro e de novo dentro do apagar, depois da última espera e sem espera até os apagar saírem.
- Item 10: além do prazo da gravação, todas as esperas do disco no baixar correm contra o Cancelar, que volta na hora. O apagar depois do Cancelar corre sozinho, depois de as operações do disco daquele baixar terminarem (no máximo 30 s), e o próximo IMPORTAR da mesma música espera essa limpeza. Cancelado no guardar do fim, a música sai inteira (`removeCachedSong`) depois de o guardar terminar.
- Item 13: a nova tentativa da lista é um `withRetries` genérico no `stemDownload.ts`, com as mesmas esperas; vale repetir com status 0 (a rede), 408, 429 e 5xx. O erro é o `CloudQueryError` do `supabase.ts`, e o hook olha só o `status`.
- Um teste da rodada (o da aba "morta") passou a cancelar no fim o baixar que ele deixa pendurado, pra marca de quem baixa agora (item 8) não passar pros outros testes.

### Portão da onda (uma vez, com caffeinate -i; logs no scratchpad da sessão, pasta gate-fix)
- vitest: 212 arquivos, 4718 testes, código 0, sem "Errors" (carga 4,20 antes e 60,03 depois). Nenhum teste de tempo falhou.
- `npx tsc -b`: 0. `npm run typecheck`: os mesmos 7 erros antigos.
- eslint nos 47 arquivos tocados desde a v1.4.26: nenhum erro novo (App 6, SeparatorStudio 7, useAudioEngine 1 e supabase 5, iguais à v1.4.26).
- `DESKTOP=1 npx vite build`: ok. `node scripts/verify-lan/run.mjs --no-build`: ok.
- `node scripts/verify-layout/run.mjs`: 466 combinações, 465 ok na rodada inteira (carga 10,81 antes e 52,87 depois); a sem resposta em 40 s (`repertorio` 1280x760, que a onda não mexe) passou sozinha (carga 45,68).
- Travessão: 0 no `git diff v1.4.26...HEAD` e 0 nas mensagens.

