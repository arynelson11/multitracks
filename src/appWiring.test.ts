// Ligações do palco novo no App (T29), conferidas no texto do código com expressões tolerantes
// (Ruling 5 da Parte 1): o App inteiro não monta no teste, então aqui fica o que não pode sumir.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NOTES_SHARED_NOTE } from './lib/liveNotes'

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
const app = read('./App.tsx')
const main = read('../electron/main.ts')
const preload = read('../electron/preload.ts')
const settingsModal = read('./components/SettingsModal.tsx')
const TRAVESSAO = String.fromCharCode(0x2014)

describe('ligações do palco novo', () => {
  it('electron/main.ts liga backgroundThrottling: false', () => expect(main).toMatch(/backgroundThrottling\s*:\s*false/))

  it('o atalho antigo sai cedo com o palco novo', () => expect(app).toMatch(/if\s*\(\s*useNewStage\s*\)\s*return/))

  // Ruling defesa (revisão das telas, I1): com uma janela do palco aberta (pads, letra, metrônomo...),
  // nenhuma tecla do palco antigo age por baixo dela, mesmo com o foco caído no body. O hasOpenStageDialog
  // diz se há janela na pilha (stageDialog.test.tsx); aqui, que o atalho sai cedo com ela, antes do Espaço.
  it('o atalho do palco antigo sai cedo com uma janela do palco aberta', () => {
    expect(app).toMatch(/import \{[^}]*\bhasOpenStageDialog\b[^}]*\} from '\.\/components\/stage\/stageDialogStack'/)
    const onKey = app.slice(app.indexOf('const onKey = (e: KeyboardEvent) => {'), app.indexOf("window.addEventListener('keydown', onKey)"))
    expect(onKey).toMatch(/if \(hasOpenStageDialog\(\)\) return/)
    expect(onKey.indexOf('if (hasOpenStageDialog()) return')).toBeLessThan(onKey.indexOf("e.code === 'Space'"))
  })

  it('o App monta o StageShell e passa o stageMode pro motor', () => {
    expect(app).toMatch(/<StageShell[\s>]/)
    expect(app).toMatch(/stageMode/)
    // Uma decisão só (R-25): a chave "novo" E a tela larga, e o motor recebe o mesmo valor.
    expect(app).toMatch(/stageVersion\s*===\s*'novo'\s*&&\s*wide/)
    expect(app).toMatch(/stageMode\s*:\s*useNewStage\s*\?\s*'novo'\s*:\s*'antigo'/)
  })

  it('COMEÇO tocando arma a primeira seção pela API de seção armada; senão volta pro 0:00 (Ruling I3-comeco)', () => {
    expect(app).toMatch(/goToStart:\s*\(\)\s*=>\s*\{\s*if\s*\(\s*startAction\(\s*isPlaying\s*,\s*sectionSpansView\.length\s*,\s*sectionGates\s*\)\s*===\s*'arm'\s*\)\s*upgradeIf\(\s*armSection\(\s*0\s*\)\s*\)\s*else\s*seekTo\(\s*0\s*\)/)
  })

  it('nenhum window.prompt no App (o Electron lança "prompt() is not supported"): renomear e o metrônomo infinito usam o diálogo do app', () => {
    expect(app).not.toMatch(/\bprompt\s*\(/)
    expect(app).toMatch(/<TextPromptDialog[\s\S]*?createEndlessMetronomeSong\(/)
    expect(app).toMatch(/<TextPromptDialog[\s\S]*?renameSong\(/)
  })

  // v1.4.32: o lápis de cada música do REPERTÓRIOS abre o mesmo diálogo do "Renomear esta música"
  // do menu FAIXAS, agora pela id da música (aberta ou não), e grava pelo mesmo renameSong.
  it('lápis do REPERTÓRIOS: renomeia a música pela id, com o diálogo e o renameSong do menu FAIXAS', () => {
    expect(app).toMatch(/<RepertoirePanel[\s\S]*?onRename=\{stageCalls\.repRename\}/)
    expect(app).toMatch(/repRename:\s*\(id: string\)\s*=>\s*promptRenameSong\(id\)/)
    expect(app).toMatch(/tracksRename:\s*\(\)\s*=>\s*\{\s*if \(activeSong\) promptRenameSong\(activeSong\.id\)\s*\}/)
    const start = app.indexOf('const promptRenameSong = (songId: string) => {')
    expect(start).toBeGreaterThan(-1)
    const fn = app.slice(start, app.indexOf('\n  }', start))
    expect(fn).toMatch(/playlist\.find\(\(s\) => s\.id === songId\)/)
    // Revisão da v1.4.32 (Minor 1): com uma pergunta aberta, o lápis de outra música não troca a
    // música do diálogo; o diálogo é montado de novo por música (key) e o título leva o nome.
    expect(fn).toMatch(/const \{ title \} = splitSongName\(song\)/)
    expect(fn).toMatch(/setTextPrompt\(\(open\) => open \?\? \{ kind: 'rename', songId: song\.id, name: song\.name, title \}\)/)
    expect(app).toMatch(/<TextPromptDialog\s+key=\{textPrompt\.songId\}\s+title=\{`Renomear \$\{textPrompt\.title\}`\}[\s\S]{0,300}renameSong\(songId, v\)/)
    expect(app).not.toContain('title="Renomear esta música"')
  })

  it('o palco novo define e redefine o tom original com a ação do palco antigo (setOriginalKey e tom de volta pro 0)', () => {
    expect(app).toMatch(/setOriginalKey:\s*\(key: string \| null\)\s*=>\s*\w+\(\s*canChangeKey\(\s*userPlan\s*\)\s*,\s*\(\)\s*=>\s*\{\s*setOriginalKey\(key\);\s*changePitch\(0\)\s*\}\s*\)/)
  })

  it('marcadores e letra acham a música da nuvem pela id (sourceId), nunca pelo nome com "contém"', () => {
    expect(app).not.toMatch(/\.includes\(\s*cs\.name\s*\)|cs\.name\.includes\(/)
    // Os marcadores no App; a letra pelo saveSongLyrics (src/lib/lyricsSave.ts), pela música do editor.
    expect(app.match(/cloudSongOf\(\s*await fetchCloudSongs\(\)\s*,\s*activeSong\s*\)/g)).toHaveLength(1)
    expect(read('./lib/lyricsSave.ts')).toMatch(/cloudSongOf\(\s*await deps\.fetchCloudSongs\(\)\s*,\s*song\s*\)/)
    expect(app).toContain('os marcadores ficam só neste aparelho')
  })

  it('letra e cifra: o editor abre com a música ativa de quando abriu e grava pela id dela (manutenção 2026-11-27)', () => {
    // Abrir guarda a música; o editor não segue mais a música ativa de agora.
    expect(app).not.toMatch(/<LyricsEditor[\s\S]{0,80}song=\{playlist\[activeSongIndex\]\}/)
    // Revisão das telas (M6): o App guarda só a id, o nome, o artista, a duração e os três textos
    // (lyricsSongOf, sem canais nem áudio); na montagem o editor recebe a versão viva pela id.
    expect(app).toMatch(/const openLyricsEditor = \(\) => \{ const s = playlist\[activeSongIndex\]; if \(s\) setLyricsEditorSong\(lyricsSongOf\(s\)\) \}/)
    expect(app).toMatch(/useState<LyricsSong \| null>\(null\)/)
    expect(app).toMatch(/<LyricsEditor\s+key=\{lyricsEditorSong\.id\}\s+song=\{playlist\.find\(\(s\) => s\.id === lyricsEditorSong\.id\) \?\? lyricsEditorSong\}/)
    // A conta mudou (saiu, caiu ou entrou outra): o editor da conta de antes sai e não volta sozinho.
    expect(app).toMatch(/if \(lyricsEditorOwner !== \(user\?\.id \?\? null\)\) \{\s*setLyricsEditorOwner\(user\?\.id \?\? null\)\s*setLyricsEditorSong\(null\)\s*\}/)
    expect(app).toMatch(/songInPlaylist=\{playlist\.some\(\(s\) => s\.id === lyricsEditorSong\.id\)\}/)
    expect(app).toMatch(/onSave=\{\(songId, data\) => saveSongLyrics\(songId, data,/)
    expect(app.match(/onClick=\{openLyricsEditor\}/g)).toHaveLength(2)
    expect(app).not.toMatch(/setIsLyricsEditorOpen/)
  })

  it('o motor recebe autoClick: canUseGeneratedClick(userPlan) e os portões das seções', () => {
    expect(app).toMatch(/autoClick:\s*canUseGeneratedClick\(userPlan\)/)
    expect(app).not.toMatch(/autoClick\s*:\s*canUseBpmDetection/)
    expect(app).toMatch(/sectionGates/)
  })

  it('handlePremiumFeature sumiu: tom por canChangeKey, biblioteca por canUsePlatformCatalog e pads da nuvem por canUseCloudPads', () => {
    expect(app).not.toMatch(/handlePremiumFeature/)
    // Tom: o palco novo (trocar o tom e o tom original) e o TOM do palco antigo.
    expect(app).toMatch(/changePitch:\s*\(semitones: number\)\s*=>\s*\w+\(\s*canChangeKey\(\s*userPlan\s*\)\s*,\s*\(\)\s*=>\s*changePitch\(semitones\)\s*\)/)
    expect(app).toMatch(/data-tour="tom" onClick=\{\(\) => \w+\(\s*canChangeKey\(\s*userPlan\s*\)\s*,\s*\(\)\s*=>\s*setIsKeyPickerOpen\(/)
    expect(app.match(/canChangeKey\(userPlan\)/g)).toHaveLength(3)
    // Biblioteca da plataforma: o palco novo, o botão do palco antigo e a gaveta do celular.
    expect(app).toMatch(/openLibrary:\s*\(\)\s*=>\s*\w+\(\s*canUsePlatformCatalog\(\s*userPlan\s*\)\s*,\s*\(\)\s*=>\s*setIsLibraryOpen\(true\)\s*\)/)
    expect(app.match(/\w+\(canUsePlatformCatalog\(userPlan\), \(\) => setIsLibraryOpen\(true\)\)/g)).toHaveLength(3)
    // Conjuntos de pads da nuvem, nos dois palcos.
    expect(app).toMatch(/padSets:\s*\(\)\s*=>\s*\w+\(\s*canUseCloudPads\(\s*userPlan\s*\)\s*,\s*\(\)\s*=>\s*setIsPadSetsModalOpen\(true\)\s*\)/)
    expect(app.match(/\w+\(canUseCloudPads\(userPlan\), \(\) => setIsPadSetsModalOpen\(true\)\)/g)).toHaveLength(2)
  })

  it('o painel de pads do celular abre pra todos (os pads rodam no aparelho)', () => {
    expect(app).toMatch(/<button onClick=\{\(\) => setMobileView\('pads'\)\}/)
  })

  it('o compasso salvo da biblioteca chega no loadFiles (sem ele o click que falta nunca é gerado)', () => {
    expect(app).toMatch(/timeSignature\s*:\s*extra\?\.timeSignature/)
  })

  it('o Metrônomo recebe o compasso da grade da música', () => expect(app).toMatch(/<MetronomeModal[^>]*initialSignature=/s))

  it('o palco recebe o aviso das saídas do plano', () => expect(app).toMatch(/outputWarning=\{\s*outputPlan\.warning\s*\}/))

  it('os nomes dos 12 tons vêm do KEY_NAMES (nenhuma cópia do array no App)', () => {
    expect(app).toMatch(/KEY_NAMES/)
    expect(app).not.toMatch(/\[\s*'C'\s*,\s*'C#'\s*,\s*'D'/)
  })

  it('a banda comanda as seções só pelos adaptadores do motor, com o portão do Studio', () => {
    expect(app).toMatch(/case 'arm-jump':[^\n]*canBandControlSections\(userPlan\)[^\n]*armJump\(/)
    expect(app).toMatch(/case 'arm-loop':[^\n]*canBandControlSections\(userPlan\)[^\n]*armLoop\(/)
    expect(app).toMatch(/case 'cancel-loop':[^\n]*canBandControlSections\(userPlan\)[^\n]*cancelLoop\(/)
  })

  it('tour do palco novo com os textos novos', () => {
    expect(app).toContain('A lista do repertório e as Anotações ficam no painel REPERTÓRIOS.')
    expect(app).toContain('Toque numa seção pra armar: ela termina, conta 1-2-3-4 no click e entra no 1.')
    expect(app).toContain('REPETIR com o número de vezes, ou ∞ e LOOP pra repetir sem parar.')
    expect(app).toContain('Tocar de novo na seção armada, no X do aviso ou Esc cancela.')
    expect(app).toContain('Teclas 1 a 9 armam, setas trocam de seção, Shift + setas andam 5 s; marcar seções fica no EDITAR.')
    expect(app).toContain('Ajustes do app, saídas de áudio (Click e Guia separados da VS) e a chave do palco. É aqui também que você reabre este tutorial.')
  })

  it('Configurações: chave do palco primeiro na aba Geral, saídas junto do seletor do aparelho', () => {
    const stage = settingsModal.indexOf('<StageVersionSetting')
    const outputs = settingsModal.indexOf('<AudioOutputsSection')
    const device = settingsModal.indexOf('<AudioOutputSelect')
    const tutorial = settingsModal.indexOf('Ver tutorial')
    expect(stage).toBeGreaterThan(0)
    expect(stage).toBeLessThan(tutorial)
    expect(outputs).toBeGreaterThan(0)
    expect(device).toBeGreaterThan(0)
    expect(Math.abs(outputs - device)).toBeLessThan(1500)
  })

  it('a biblioteca pergunta ao Livre com cloud:<id> antes de baixar', () => {
    expect(app).toMatch(/onBeforeDownload=\{\(songId\)\s*=>[\s\S]{0,200}cloud:\$\{songId\}/)
  })

  it('importar, repertório, próxima, anterior e .zip passam pelas versões com o Livre nos dois palcos', () => {
    for (const n of ['importFilesGated', 'jumpToSongGated', 'nextSongGated', 'prevSongGated', 'exportZipGated', 'importZipGated']) {
      expect(app).toMatch(new RegExp(`\\b${n}\\(`))
    }
    expect(app).not.toMatch(/onClick=\{nextSong\}|onClick=\{prevSong\}|onChange=\{handleImport\}/)
  })

  it('nenhum caminho antigo troca de música, importa ou mexe no .zip por fora das versões com o Livre (Ruling R9)', () => {
    // jumpToSong( só dentro do jumpToSongGated (o destructure do motor não tem parêntese).
    expect(app.match(/\bjumpToSong\(/g)).toHaveLength(1)
    expect(app).toMatch(/const jumpToSongGated = (?:useCallback\()?\(i: number\) => \{[^}]*\}\s*jumpToSong\(i\)/)
    // Próxima e anterior do motor só dentro das versões com o Livre.
    expect(app.match(/\bnextSong\(\)/g)).toHaveLength(1)
    expect(app).toMatch(/const nextSongGated = (?:useCallback\()?\(\) => \{[\s\S]{0,200}\bnextSong\(\)/)
    expect(app.match(/\bprevSong\(\)/g)).toHaveLength(1)
    expect(app).toMatch(/const prevSongGated = (?:useCallback\()?\(\) => \{[\s\S]{0,300}\bprevSong\(\)/)
    // Arquivos do aparelho e da biblioteca: todo loadFiles( passa pelo carregamento que abre a música no Livre.
    const loads = app.match(/\bloadFiles\(/g) ?? []
    expect(loads.length).toBeGreaterThan(0)
    expect(app.match(/loadAsCurrent\(\(\) => loadFiles\(/g)).toHaveLength(loads.length)
    expect(app).not.toMatch(/loadFiles\(e\.target\.files\)/)
    // v1.4.27-fix, item 15: os arquivos da Biblioteca vão direto pro loadFiles (que aceita File[]), sem o
    // DataTransfer (que não existe em Safari antigo e só copiava a lista).
    expect(app).not.toMatch(/new DataTransfer\(\)/)
    expect(app).toMatch(/loadAsCurrent\(\(\) => loadFiles\(files, fullName, coverUrl \|\| undefined, markers, originalKey \?\? null, bpm, \{/)
    // v1.4.27, item 6 (revisão da v1.4.26, M1): a Biblioteca sabe se a música abriu. O onDownload
    // devolve o resultado do loadFiles (com o andamento da decodificação) e a exceção vira falso,
    // sem rejeição solta no console.
    expect(app).toMatch(/onDownload=\{async \(files, songName, coverUrl, markers, originalKey, artist, bpm, extra, songId, onProgress\) => \{\s*(?:\/\/[^\n]*\n\s*)*try \{[\s\S]{0,1200}loadAsCurrent\(\(\) => loadFiles\([\s\S]{0,700}onProgress,[\s\S]{0,200}\.then\(\(ok\) => \{ opened = ok \}\)\)[\s\S]{0,80}return opened[\s\S]{0,80}\} catch \(e\) \{[\s\S]{0,200}return false/)
    // Salvar e Carregar .zip.
    expect(app).not.toMatch(/onClick=\{handleExport\}/)
    expect(app.match(/\bhandleExport\(/g)).toHaveLength(1)
    expect(app).toMatch(/const exportZipGated = \(\) => \{[\s\S]{0,200}\bhandleExport\(\)/)
    expect(app.match(/\bimportPlaylist\(/g)).toHaveLength(1)
    expect(app).toMatch(/const importZipGated = \(file: File\) => \{[\s\S]{0,200}\bimportPlaylist\(file\)/)
  })

  it('no Livre, próxima, anterior e .zip pedem a tela do repertório; abrir outra música pede a das músicas do mês', () => {
    expect(app).toMatch(/const nextSongGated = (?:useCallback\()?\(\) => \{[\s\S]{0,200}livre\.requestLimit\('repertoire'\)/)
    expect(app).toMatch(/const prevSongGated = (?:useCallback\()?\(\) => \{[\s\S]{0,300}livre\.requestLimit\('repertoire'\)/)
    expect(app).toMatch(/const exportZipGated = \(\) => \{[\s\S]{0,200}livre\.requestLimit\('repertoire'\)/)
    expect(app).toMatch(/const importZipGated = \(file: File\) => \{[\s\S]{0,200}livre\.requestLimit\('repertoire'\)/)
    expect(app).toMatch(/const jumpToSongGated = (?:useCallback\()?\(i: number\) => \{[^}]*canOpenSong\(stageSongKey\([^}]*livre\.requestLimit\('stage-songs'\)/)
    expect(app).toMatch(/const importFilesGated = \(files: FileList\) => \{[^}]*canOpenNewSong\(\)[^}]*livre\.requestLimit\('stage-songs'\)/)
  })

  it('tirar a música atual no Livre: a seguinte só vira a atual pelo portão; recusada, não sobra música atual e a tela é pedida', () => {
    // Os dois palcos tiram música só pela versão com o Livre (o painel REPERTÓRIOS e a lixeira do cartão do palco antigo).
    expect(app).toMatch(/repRemove:\s*\(id: string\)\s*=>\s*removeSongGated\(id\)/)
    expect(app).toMatch(/removeSongGated\(song\.id\)/)
    // removeSongFromPlaylist( só dentro do removeSongGated: a troca recusada e a normal.
    expect(app.match(/\bremoveSongFromPlaylist\(/g)).toHaveLength(2)
    expect(app).toMatch(/const removeSongGated = \(id: string\) => \{[\s\S]{0,300}livre\.isLivre && removalOpensRefusedSong\(playlist, activeSongIndex, id, \(s\) => livre\.canOpenSong\(stageSongKey\(s\), stageSongOpenOpts\(s, new Date\(\)\)\)\)[\s\S]{0,100}removeSongFromPlaylist\(id, \{ openNext: false \}\)[\s\S]{0,60}livre\.requestLimit\('stage-songs'\)[\s\S]{0,60}\}\s*removeSongFromPlaylist\(id\)/)
  })

  it('comandos next, prev e select-song da banda passam pelas versões com o Livre', () => {
    expect(app).toMatch(/case 'next':\s*nextSongGated\(\)/)
    expect(app).toMatch(/case 'prev':\s*prevSongGated\(\)/)
    expect(app).toMatch(/case 'select-song':[^\n]*jumpToSongGated\(/)
  })

  // Revisão macro 1b (parte 2, M3): sem música atual, a banda não vê a primeira do repertório como "próxima".
  it('a próxima que o celular da banda vê sai do nextSongAfter (nula sem música atual)', () => {
    expect(app).toMatch(/const _next = nextSongAfter\(playlist, activeSongIndex\)/)
    expect(app).not.toMatch(/playlist\[activeSongIndex \+ 1\]/)
  })

  // Revisão macro 1b (Ruling pads-tocando): no Livre, recurso pago tocado com a música tocando não
  // abre os Planos por cima do palco; eles esperam a música parar e, abertos tocando, sem desconto.
  it('recurso pago no Livre tocando: os Planos esperam a música parar e não mostram o desconto', () => {
    expect(app).toMatch(/const openPlans = usePlansWhenQuiet\(livre\.isLivre, engineQuiet, \(\) => setIsPricingOpen\(true\)\)/)
    expect(app).toMatch(/const hidePlansOffer = livre\.isLivre && !engineQuiet/)
    const withPlan = app.match(/const withPlan = \(allowed: boolean, action: \(\) => void\) => \{[\s\S]*?\n {2}\}/)![0]
    expect(withPlan).toMatch(/openPlans\(\)/)
    expect(withPlan).not.toMatch(/setIsPricingOpen/)
    expect(app).toMatch(/const upgradeIf = \(r: \{ upgrade: boolean \}\) => \{ if \(r\.upgrade\) openPlans\(\) \}/)
    expect(app).toMatch(/openUpgrade: \(\) => openPlans\(\)/)
    expect(app).toMatch(/onUpgrade=\{\(\) => openPlans\(\)\}/)
    const modals = app.match(/<PricingModal [\s\S]*?\/>/g) ?? []
    expect(modals).toHaveLength(2)
    for (const m of modals) expect(m).toMatch(/hideOffer=\{hidePlansOffer\}/)
  })

  // Ruling hideOffer-config-1b: os Planos abertos pelas Configurações > Assinatura também escondem o desconto tocando.
  it('o App passa o hidePlansOffer pro SettingsModal, que repassa pro PricingModal dele', () => {
    const settings = app.match(/<SettingsModal\s[\s\S]*?\/>/)![0]
    expect(settings).toMatch(/hideOffer=\{hidePlansOffer\}/)
    const plans = settingsModal.match(/<PricingModal [\s\S]*?\/>/g) ?? []
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatch(/hideOffer=\{hideOffer\}/)
  })

  // Revisão macro 1b (Ruling AUTO-livre): o AUTO travado no Livre, nos dois palcos.
  it('AUTO no Livre: os dois palcos passam pelo setEndModeGated, que pede a tela do repertório', () => {
    expect(app).toMatch(/const autoNextAllowed = !livre\.isLivre/)
    expect(app).toMatch(/const shownMode = shownEndMode\(playbackMode, autoNextAllowed\)/)
    expect(app).toMatch(/if \(m === 'continue' && !autoNextAllowed\) \{ livre\.requestLimit\('repertoire'\); return \}/)
    expect(app).toMatch(/setEndMode: \(m: 'continue' \| 'stop' \| 'fade-out'\) => setEndModeGated\(m\)/)
    // Palco antigo: os três botões e o que alterna (celular deitado) mostram o shownMode.
    expect(app).toMatch(/onClick=\{\(\) => setEndModeGated\('continue'\)\}/)
    expect(app).toMatch(/onClick=\{\(\) => setEndModeGated\(cycleEndMode\(playbackMode, autoNextAllowed\)\)\}/)
    expect(app).toMatch(/▶ AUTO\{!autoNextAllowed && <span[^>]*>LIVRE<\/span>\}/)
    // Ninguém mais troca o modo de fim por fora do portão.
    expect(app.match(/setPlaybackMode\(/g)).toHaveLength(1)
  })

  // Revisão macro 1b (vocabulário): na tela é "multitracks", nunca "Stems".
  it('o menu de importar diz Importar multitracks, nos dois lugares', () => {
    expect(app).not.toMatch(/Importar Stems/i)
    expect(app.match(/Importar multitracks<\/span>/g)).toHaveLength(2)
  })

  it('o motor recebe autoNext pelo plano', () => { expect(app).toMatch(/autoNext:\s*isAdmin\s*\|\|\s*canUseRepertoire\(userPlan\)/) })

  it('a música atual conta pelo stageSongKey', () => { expect(app).toMatch(/noteSongOpened\(stageSongKey\(/) })

  it('um useLivre só no App, depois do hostActive e antes da entrada do buildStageView, com o Ao Vivo ligado nele (T18)', () => {
    expect(app.match(/\buseLivre\(/g)).toHaveLength(1)
    const host = app.indexOf('const hostActive =')
    const expired = app.indexOf('const onLiveExpired =')
    const hook = app.indexOf('const livre = useLivre(')
    const view = app.indexOf('const stageView =')
    expect(host).toBeGreaterThan(0)
    expect(expired).toBeGreaterThan(host)
    expect(hook).toBeGreaterThan(expired)
    expect(view).toBeGreaterThan(hook)
    expect(app).toMatch(/useLivre\(\{\s*userId: user\?\.id \?\? null,\s*plan: userPlan,\s*isAdmin,\s*busy: \{ isPlaying, isCountingIn \},\s*liveActive: hostActive\b/)
    // Com a sessão do Ao Vivo ligada, o selo leva o tempo que falta (Ruling relogio-livre).
    expect(app).toMatch(/livre:\s*livre\.isLivre\s*\?\s*\{ \.\.\.livre\.stage, liveLeftMs: hostActive \? livre\.live\.remainingMs : null \}\s*:\s*null/)
  })

  // Revisão macro 1b (Ruling relogio-livre): o tempo que falta do Ao Vivo do Livre em texto na
  // janela do Ao Vivo (uma prop e uma linha no LiveModeModal) e no selo, com a sessão ligada.
  it('a janela do Ao Vivo recebe o tempo que falta do Livre', () => {
    expect(app).toMatch(/<LiveModeModal[\s\S]*?livreTimeLeft=\{livre\.isLivre \? livreLiveLeftText\(livre\.live\.remainingMs\) : null\}/)
    const modal = read('./components/LiveModeModal.tsx')
    expect(modal).toMatch(/livreTimeLeft\?: string \| null;/)
    expect(modal).toMatch(/\{livreTimeLeft && <p role="timer"[^>]*>\{livreTimeLeft\}<\/p>\}/)
    expect(app).toMatch(/isPadPanelOpen, activeNote, settings\.autoPan, livre\.isLivre, livre\.stage, livre\.live,/)
  })

  it('a tela de limite está no App e desliga os atalhos', () => {
    expect(app).toMatch(/<LimitGate[\s\S]*?kind=\{livre\.limit\}/)
    expect(app).toMatch(/stageKeyboard\s*=[\s\S]{0,400}livre\.limit\s*===\s*null/)
    // Palco antigo: como o diálogo do app (textPrompt), o teclado não age por baixo da tela de limite.
    expect(app).toMatch(/if \(textPrompt !== null\) return[\s\S]{0,300}if \(livre\.limit !== null\) return/)
  })

  it('"Ver todos os planos" fecha a tela de limite antes de abrir os Planos (a tela fica por cima deles)', () => {
    expect(app).toMatch(/<LimitGate[^>]*onSeePlans=\{\(\)\s*=>\s*\{\s*livre\.closeLimit\(\);\s*setIsPricingOpen\(true\)\s*\}\}/)
  })

  it('o selo grava o clique e abre os Planos', () => { expect(app).toMatch(/openLivreBadge:\s*\(\)\s*=>\s*\{\s*trackAd\('ad_clicked',\s*'badge'\)/) })

  it('a sessão do Ao Vivo conta os minutos do Livre e, quando acabam, desliga a banda sem tocar no motor', () => {
    const body = app.match(/const onLiveExpired = \(\) => \{[^}]*\}/)![0]
    expect(body).toMatch(/handleStopLiveMode\(\)/)
    expect(body).toMatch(/setRemoteSessionCode\(null\)/)
    expect(body).toMatch(/setApprovedIps\(\[\]\)/)
    expect(body).not.toMatch(/\b(pause|stopAll\w*|cancelCountIn)\(/)
    expect(app).toMatch(/liveActive:\s*hostActive/)
    // Ruling R16-mudada: na rede local o tempo só corre com um celular conectado; na sessão pela
    // nuvem (o líder não vê quem entrou, Ruling T18-remoto) corre enquanto ela estiver ligada.
    expect(app).toMatch(/liveActive:\s*hostActive\s*&&\s*\(\s*connectedIps\.length\s*>\s*0\s*\|\|\s*remoteSessionCode\s*!==\s*null\s*\)/)
    // Desligar o servidor esvazia a lista de celulares (o Electron não manda a lista vazia depois de
    // fechar): senão, ligar o HOST de novo contaria os minutos com celular que já saiu.
    const stop = app.match(/const handleStopLiveMode = async \(\) => \{[\s\S]*?\n {2}\}/)![0]
    expect(stop).toMatch(/setConnectedDevices\(\[\]\)/)
    expect(stop).not.toMatch(/\b(pause|stopAll\w*|cancelCountIn)\(/)
  })

  it('começar o Ao Vivo no Livre sem minutos pede a tela live', () => {
    expect(app).toMatch(/canStartLive\(\)[\s\S]{0,120}requestLimit\('live'\)/)
    const start = app.match(/const handleStartLiveMode = async \(\) => \{[\s\S]*?\n {2}\}/)![0]
    // O portão antigo (Ao Vivo só no pago) saiu: todos os planos abrem o HOST.
    expect(start).not.toMatch(/canUseLiveMode|setIsPricingOpen/)
    expect(start).toMatch(/^const handleStartLiveMode = async \(\) => \{[\s\S]{0,400}if \(!livre\.canStartLive\(\)\) \{\s*livre\.requestLimit\('live'\)\s*return\s*\}[\s\S]*?setIsLiveModeOpen\(true\)/)
    expect(app).not.toMatch(/\bcanUseLiveMode\b/)
  })

  it('o 2º celular no Livre pede a tela do celular a mais; no pago passa do teto e abre os Planos', () => {
    // Teto pelo plano; o admin nunca tem o limite do Livre (no plano Livre fica sem teto).
    expect(app).toMatch(/const liveDeviceCap = isAdmin && planTier\(userPlan\) === 'free' \? Infinity : maxLiveDevices\(userPlan\)/)
    const one = app.match(/const approveLiveDevice = \(ip: string\) => \{[\s\S]*?\n {2}\}/)![0]
    expect(one).toMatch(/approvedIps\.length >= liveDeviceCap\)\s*\{\s*if \(livre\.isLivre\) livre\.requestLimit\('live-devices'\)\s*else setIsPricingOpen\(true\)\s*return\s*\}/)
    const all = app.match(/const approveAllLiveDevices = \(\) => \{[\s\S]*?\n {2}\}/)![0]
    expect(all).toMatch(/connectedIps\.slice\(0, liveDeviceCap\)/)
    expect(all).toMatch(/connectedIps\.length > liveDeviceCap && livre\.isLivre\) livre\.requestLimit\('live-devices'\)/)
    // A tela dos minutos ("Os 10 minutos de hoje com a banda acabaram") fica só pro começo sem minutos.
    expect(one).not.toMatch(/requestLimit\('live'\)/)
    expect(all).not.toMatch(/requestLimit\('live'\)/)
    // Nenhum efeito escondido dentro da função que atualiza o estado (o React pede que ela seja pura).
    expect(app).not.toMatch(/setApprovedIps\(prev => \{[\s\S]{0,300}?(setIsPricingOpen|requestLimit)\(/)
    expect(app).toMatch(/onToggleDevice=\{approveLiveDevice\}/)
    expect(app).toMatch(/onToggleAll=\{approveAllLiveDevices\}/)
  })

  it('a tela inicial tem o AdSlot home e o PricingModal', () => {
    const start = app.indexOf('// ───────────────── SPLASH')
    const end = app.indexOf('// Editor de marcadores do admin', start)
    expect(start).toBeGreaterThan(0)
    expect(end).toBeGreaterThan(start)
    const splash = app.slice(start, end)
    expect(splash).toMatch(/<AdSlot[\s\S]*?placement="home"[\s\S]*?userId=\{user\.id\}[\s\S]*?isLivre=\{livre\.isLivre\}[\s\S]*?quiet=\{engineQuiet\}[\s\S]*?onCta=\{\(\) => setIsPricingOpen\(true\)\}/)
    // Embaixo dos dois botões: o AdSlot vai no `ad` da HomeScreen, que põe ele depois dos dois
    // (homeScreen.test.tsx confere a ordem na página).
    expect(splash).toMatch(/<HomeScreen[\s\S]*?ad=\{[\s\S]*?<AdSlot[\s\S]*?placement="home"/)
    expect(splash).toMatch(/<PricingModal isOpen=\{isPricingOpen\} onClose=\{\(\) => setIsPricingOpen\(false\)\} hideOffer=\{hidePlansOffer\} \/>/)
    // Música parada de verdade: nem tocando, nem na pré-contagem.
    expect(app).toMatch(/const engineQuiet = !isPlaying && !isCountingIn\b/)
  })

  it('a tela inicial é a HomeScreen, com o Multitracks ligando o motor só sem isReady', () => {
    const start = app.indexOf('// ───────────────── SPLASH')
    const splash = app.slice(start, app.indexOf('// Editor de marcadores do admin', start))
    expect(splash).toMatch(/if \(!isReady \|\| forceShowSplash\) \{/)
    expect(splash).toMatch(/<HomeScreen[\s\S]*?restoring=\{isRestoring\}/)
    expect(splash).toMatch(/<HomeScreen[\s\S]*?onMultitracks=\{\(\)\s*=>\s*\{\s*setForceShowSplash\(false\);?\s*if\s*\(!isReady\)\s*initEngine\(\)/)
    expect(splash).toMatch(/onSeparator=\{\(\)\s*=>\s*setIsSeparatorOpen\(true\)\}/)
    // O visual antigo da tela inicial saiu do App (a vista é a HomeScreen).
    expect(splash).not.toMatch(/hw-btn|animate-led|text-purple|bg-\[#0a0a0c\]/)
  })

  it('o AdSlot home continua na tela inicial, no ad da HomeScreen', () => {
    expect(app).toMatch(/<HomeScreen[\s\S]*?ad=\{[\s\S]*?<AdSlot[\s\S]*?placement="home"/)
  })

  it('as Novidades esperam a música parar, com o mesmo engineQuiet do anúncio', () => {
    const at = app.indexOf('setShowWhatsNew(true), 700)')
    expect(at).toBeGreaterThan(0)
    const effect = app.slice(app.lastIndexOf('useEffect(', at), app.indexOf('])', at) + 2)
    expect(effect).toMatch(/if \(!user \|\| !isReady \|\| forceShowSplash \|\| showTour \|\| !engineQuiet\) return/)
    // A música que começa nos 700 ms cancela a abertura (o efeito roda de novo e limpa o timer).
    expect(effect).toMatch(/return \(\) => clearTimeout\(t\)\s*\}, \[[^\]]*\bengineQuiet\b[^\]]*\]\)$/)
    // Só esse efeito abre as Novidades.
    expect(app.match(/setShowWhatsNew\(true\)/g)).toHaveLength(1)
  })

  // v1.4.27, item 8: a música que derrubou a página sai do repertório na restauração e o palco diz isso,
  // em âmbar, sem tela por cima e nunca tocando, nos dois palcos (fora do ramo do palco novo).
  it('a frase da música que não terminou de abrir aparece nos dois palcos, sem tela por cima', () => {
    expect(app).toMatch(/<Toast open=\{unfinishedSongs\.length > 0\} onClose=\{dismissUnfinishedSongs\} playing=\{isPlaying \|\| isCountingIn\} tone="alert"[^>]*>\s*\{unfinishedSongText\(unfinishedSongs\)\}\s*<\/Toast>/)
    const toast = app.indexOf('<Toast open={unfinishedSongs.length > 0}')
    const settings = app.indexOf('{/* Settings Modal */}')
    const oldStageEnd = app.lastIndexOf('      </>\n      )}', settings)
    expect(toast).toBeGreaterThan(oldStageEnd)
    expect(toast).toBeLessThan(settings)
  })

  it('nenhum alert, confirm ou prompt novo no App', () => {
    // Os 4 de hoje: o editor de marcadores do admin.
    expect(app.match(/\balert\s*\(/g)).toHaveLength(4)
    expect(app).not.toMatch(/\b(confirm|prompt)\s*\(/)
  })

  it('nenhum travessão nas linhas novas do App, das Configurações e do Electron', () => {
    for (const text of [app, settingsModal, main]) {
      for (const line of text.split('\n')) if (/StageShell|useNewStage|stageMode|StageVersionSetting|AudioOutputsSection|backgroundThrottling/.test(line)) expect(line).not.toContain(TRAVESSAO)
    }
  })
})

// Parte 3 (faixa D): a música separada abre no palco, com o painel SEPARAÇÃO.
describe('separação abrindo no palco', () => {
  it('o App entrega a separação pro palco pelo loadFiles com a ligação e o mixer salvo', () => {
    expect(app).toMatch(/const openSeparationOnStage = \(o: StageSeparationOpen\) => \{[\s\S]{0,200}setIsSeparatorOpen\(false\)[\s\S]{0,80}setForceShowSplash\(false\)[\s\S]{0,80}initEngine\(\)/)
    // Revisão M5: nenhum arquivo na mão, sem fabricar um FileList (new DataTransfer pode lançar e deixar as faixas sem aviso).
    expect(app).toMatch(/loadAsCurrent\(\(\) => loadFiles\(\[\], meta\.name, undefined, undefined, meta\.originalKey, meta\.bpm, \{/)
    expect(app).not.toMatch(/const dt = new DataTransfer\(\)\s*\/\/ Pelo mesmo carregamento do Livre/)
    expect(app).toMatch(/separation:\s*meta\.separation/)
    expect(app).toMatch(/channelStates:\s*separationChannelStates\(stemsToOpen\(o\.sep\)\)/)
    // Espera o motor pronto e o repertório restaurado (a regra em si: stageHandoff.test.ts).
    expect(app).toMatch(/const step = pendingSeparationStep\(o\.sep\.id, \{ isReady, isRestoring \}, playlist\)\s*if \(step === 'esperar'\) return/)
  })

  it('sep-1 C1: a separação que o repertório restaurado já tem só pula, sem carregar de novo', () => {
    expect(app).toMatch(/const arrived = \(\) => setSeparationArrival\(\{ sepId: o\.sep\.id, justSeparated: o\.justSeparated \}\)[\s\S]{0,120}if \(step === 'pular'\) \{ dropStoredStems\(stems, 'ja-no-repertorio'\); arrived\(\); return \}/)
    // O pular vem antes do carregamento.
    expect(app.indexOf("if (step === 'pular')")).toBeLessThan(app.indexOf('loadFiles([], meta.name'))
  })

  it('Ruling SEP-memoria (manutenção 2026-11-27): as faixas descem pro aparelho e o palco lê de lá; a que não entra sai', () => {
    // O Separador grava cada faixa pelo motor enquanto baixa; o App só segura as ids.
    expect(app).toMatch(/const separationStemStore: StemStore = \{ put: putStagedStem, discard: discardStagedStems \}/)
    expect(app).toMatch(/<SeparatorStudio [\s\S]{0,400}stemStore=\{separationStemStore\} \/>/)
    // O loadFiles recebe as ids (storedStems) e nenhum arquivo na mão.
    expect(app).toMatch(/channelStates: separationChannelStates\(stemsToOpen\(o\.sep\)\), storedStems: stems,/)
    expect(app).not.toMatch(/for \(const f of o\.\w+\) dt\.items\.add/)
    // A que não entra sai do aparelho: outra separação chegou antes, já estava no repertório, ou o motor recusou.
    expect(app).toMatch(/if \(pendingStemsRef\.current\) dropStoredStems\(pendingStemsRef\.current, 'substituida'\)\s*pendingStemsRef\.current = o\.stems/)
    expect(app).toMatch(/setPendingSeparation\(null\)\s*pendingStemsRef\.current = null/)
    // Revisão M1: em todo caso que a música não entrou, as faixas saem (o motor já desfaz o registro).
    expect(app).toMatch(/\.then\(\(ok\) => \{ entered = ok \}\)/)
    // Quais saem: storedStemsToDrop (stageHandoff.test.ts); o App passa o que aconteceu.
    expect(app).toMatch(/dropStoredStems\(stems, entered \? 'entrou' : 'nao-entrou'\)\s*if \(entered\) arrived\(\)\s*else (?:if \(!tooBig\) )?setSeparationLoadFailed\(true\)/)
    expect(app).toMatch(/const ids = storedStemsToDrop\(stems, outcome\)\s*if \(ids\.length === 0\) return\s*void discardStagedStems\(ids\)/)
    expect(app).not.toMatch(/refused/)
  })

  it('M3: tirar as faixas que falha fica no console, nunca vira erro solto', () => {
    expect(app).toMatch(/void discardStagedStems\(ids\)\.catch\(\(e\) => \{ console\.error\(/)
  })

  it('com a VS tocando a separação espera a parada pra virar a atual', () => {
    expect(app).toMatch(/separationArrival[\s\S]{0,400}const quietNow = !isPlaying && !isCountingIn[\s\S]{0,80}if \(i < 0 \|\| !quietNow\) return/)
    expect(app).toMatch(/findSeparationSong\(playlist, arrival\.sepId\)/)
  })

  it('separação já no repertório: só pula, sem baixar de novo', () => {
    expect(app).toMatch(/if \(o\.stems\) \{[\s\S]{0,300}setPendingSeparation\(o\)\s*\}\s*else setSeparationArrival\(/)
    expect(app).toMatch(/stageSeparationIds = useMemo\(\(\) => new Set\(playlist\.flatMap\(\(s\) => \(s\.separation \? \[s\.separation\.id\] : \[\]\)\)\)/)
  })

  it('a gaveta SEPARAÇÃO entra na casca e o Livre baixa e salva pela tela de limite download', () => {
    expect(app).toMatch(/separation:\s*separationPanelShown \? \(\s*<SeparationPanel/)
    expect(app).toMatch(/onLimit=\{\(\) => requestLivreLimit\('download'\)\}/)
    expect(app).toMatch(/const requestLivreLimit = livre\.requestLimit/)
    expect(app).toMatch(/const canDownloadSeparation = isAdmin \|\| canDownloadStems\(userPlan\)/)
    expect(app).toMatch(/const canCloudSaveSeparation = isAdmin \|\| planTier\(userPlan\) !== 'free'/)
    expect(app).toMatch(/const separationPanelShown = !!activeSong\?\.separation && separationPanelSongId === activeSong\.id/)
    // O anúncio do fim no painel: só no Livre, com a separação que acabou de terminar, parado.
    expect(app).toMatch(/<AdSlot placement="separation-done"[^>]*quiet=\{!isPlaying && !isCountingIn\}[^>]*justSeparated/)
    expect(app).toMatch(/const showSeparationAd = livre\.isLivre && justSeparatedId !== null/)
  })

  it('as ferramentas trocam o canal pela troca atômica do motor', () => {
    expect(app).toMatch(/replaceAppChannel\(activeSong\.id, names, file\)/)
    expect(app).toMatch(/busy: isPlaying \|\| isCountingIn/)
  })

  it('a música atual e o pulo do repertório passam stageSongOpenOpts', () => {
    expect(app.match(/stageSongOpenOpts\(/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
    expect(app).toMatch(/noteSongOpened\(stageSongKey\(activeSong\), stageSongOpenOpts\(activeSong, new Date\(\)\)\)/)
    expect(app).toMatch(/canOpenSong\(stageSongKey\(song\), stageSongOpenOpts\(song, new Date\(\)\)\)/)
  })

  it('menu FAIXAS tem Separação e Minhas separações', () => {
    expect(app).toMatch(/hasSeparation && \([\s\S]{0,200}onSeparation\(\)[\s\S]{0,120}Separação/)
    expect(app).toMatch(/onMySeparations\(\) \}\}>[\s\S]{0,120}Minhas separações/)
    expect(app).toMatch(/hasSeparation=\{hasSongSeparation\} onSeparation=\{stageCalls\.tracksSeparation\} onMySeparations=\{stageCalls\.tracksMySeparations\}/)
  })

  it('o Separador recebe stageAvailable pelo wantNewStage', () => {
    expect(app).toMatch(/<SeparatorStudio[\s\S]*?stageAvailable=\{wantNewStage\}/)
    expect(app).toMatch(/<SeparatorStudio[\s\S]*?stageSeparationIds=\{stageSeparationIds\}/)
    expect(app).toMatch(/<SeparatorStudio[\s\S]*?onOpenOnStage=\{openSeparationOnStage\}/)
  })

  it('publicar na nuvem pela gaveta: janela do palco que não fecha publicando e o teclado do palco desligado', () => {
    expect(app).toMatch(/<StageDialog[\s\S]{0,120}open=\{cloudSaveShown\}[\s\S]{0,300}closeDisabled=\{stageSeparation\.busy === 'cloud'\}/)
    // sep-1 M2: o teclado do palco segue a mesma condição da janela.
    expect(app).toMatch(/livre\.limit === null && !cloudSaveShown/)
    expect(app).toMatch(/const cloudSaveShown = !!stageSeparation\.sep && cloudSaveSongId !== null && cloudSaveSongId === activeSongId/)
  })

  it('sep-1 I6 e M2: a gaveta e a janela de publicar são da música em que abriram; trocar de música fecha as duas', () => {
    expect(app).toMatch(/useEffect\(\(\) => \{\s*const left = panelSongRef\.current[\s\S]{0,200}setSeparationPanelSongId\(\(id\) => \(id === left \? null : id\)\)\s*setCloudSaveSongId\(\(id\) => \(id === left \? null : id\)\)\s*\}, \[activeSongId\]\)/)
    // Só a chegada (parada) e o FAIXAS > Separação abrem a gaveta.
    expect(app.match(/setSeparationPanelSongId\((?!null\)|\(id\))/g)).toHaveLength(2)
    expect(app).toMatch(/const quietNow = !isPlaying && !isCountingIn[\s\S]{0,300}setSeparationPanelSongId\(playlist\[i\]\.id\)/)
    expect(app).toMatch(/tracksSeparation: \(\) => \{ setSeparationTab\('faixas'\); setSeparationPanelSongId\(activeSong\?\.id \?\? null\) \}/)
    expect(app).toMatch(/onOpenCloudSave=\{stageCalls\.openSeparationCloudSave\}/)
  })

  it('sep-1 I5: a separação sai do estado quando o carregamento pega as faixas', () => {
    expect(app).toMatch(/if \(step === 'esperar'\) return\s*\/\/[^\n]*\n\s*setPendingSeparation\(null\)/)
    expect(app).not.toMatch(/pendingSeparationSeen/)
  })

  it('sep-1 M3: nada decodificou, a frase aparece no palco (nunca tocando) e a chegada não fica pendente', () => {
    expect(app).toMatch(/\.then\(\(ok\) => \{ entered = ok \}\)\)/)
    expect(app).toMatch(/\.then\(\(\) => \{[\s\S]{0,300}if \(entered\) arrived\(\)\s*else (?:if \(!tooBig\) )?setSeparationLoadFailed\(true\)\s*\}\)/)
    expect(app).toMatch(/<Toast open=\{separationLoadFailed\}[\s\S]{0,200}playing=\{isPlaying \|\| isCountingIn\}[\s\S]{0,80}\{STAGE_LOAD_ERROR_TEXT\}/)
  })

  it('nenhum alert, confirm ou prompt novo no App', () => {
    expect(app.match(/\balert\(/g)?.length ?? 0).toBe(4)
    expect(app).not.toMatch(/window\.(prompt|confirm)\(/)
  })
})

// Integração com o Holyrics (2026-11-28): o pedido sai do processo principal, validado e com prazo.
describe('Holyrics no app de computador', () => {
  it('o main atende o holyrics-call pelo callHolyrics, com o fetch dele e só os quatro campos do renderer', () => {
    expect(main).toMatch(/import \{ callHolyrics \} from '\.\.\/src\/lib\/holyrics\/request'/)
    const at = main.indexOf("ipcMain.handle('holyrics-call'")
    expect(at).toBeGreaterThan(-1)
    const handler = main.slice(at, main.indexOf('\n\n', at))
    expect(handler).toMatch(/callHolyrics\(\{/)
    expect(handler).toMatch(/fetchImpl: fetch/)
    // O renderer não escolhe o prazo nem o fetch: nada de espalhar o pedido inteiro.
    expect(handler).not.toMatch(/\.\.\.\s*\w/)
    expect(handler).not.toMatch(/console\./)
  })

  it('o App liga o useHolyricsFollow com o estado do HOST_STATE: a música atual, tocando, o relógio do motor e as seções', () => {
    expect(app).toMatch(/import \{ holyricsTitleOf, useHolyricsFollow, useHolyricsSettings \} from '\.\/hooks\/useHolyricsFollow'/)
    const at = app.indexOf('useHolyricsFollow({')
    expect(at).toBeGreaterThan(app.indexOf('useLiveSync({'))
    const call = app.slice(at, app.indexOf('}, holyricsCall)', at))
    expect(call).toMatch(/enabled: isDesktopApp && holyrics\.enabled && holyrics\.token\.trim\(\) !== ''/)
    expect(call).toMatch(/songId: activeSong\?\.id \?\? null/)
    // Revisão, achado 1: a Biblioteca e a separação gravam "Artista - Título"; vale o título, como o palco mostra.
    expect(call).not.toMatch(/songName: activeSong\?\.name/)
    expect(app).toMatch(/const holyricsSong = holyricsTitleOf\(activeSong\)/)
    expect(call).toMatch(/songName: holyricsSong\.title/)
    expect(call).toMatch(/songArtist: holyricsSong\.artist/)
    // Revisão, achado 6: o motor liga o isPlaying junto da pré-contagem; a letra só abre quando a música toca.
    expect(call).toMatch(/isPlaying: isPlaying && !isCountingIn,/)
    expect(call).toMatch(/position: heardPosition/)
    expect(call).toMatch(/markers: holyricsMarkers/)
    // A letra no tempo do playback (2026-11-29): a mesma letra sincronizada da tela de Letra.
    expect(call).toMatch(/lyricsSynced: activeSong\?\.lyricsSynced \?\? null/)
    expect(call).toMatch(/armed: sectionIntent != null \|\| transitionView != null \|\| activeLoop != null \|\| pendingJump != null/)
    // As seções como o HOST_STATE: as do palco novo (as spans) ou as marcas da música no palco antigo.
    expect(app).toMatch(/const holyricsMarkers = useMemo\(\(\) => \(stageView\s*\?\s*stageView\.sections\.map\(\(sec\) => \(\{ time: sec\.start, name: sec\.label \}\)\)\s*:\s*\(activeSong\?\.markers \?\? \[\]\)\.map\(\(m\) => \(\{ time: m\.time, name: m\.label \}\)\)\)/)
    // O pedido vai pelo canal do app de computador, com o endereço e o código das Configurações.
    expect(app).toMatch(/holyricsCallVia\(window\.playbackDesktop\.holyricsCall, holyrics\)/)
  })

  it('o preload expõe o holyricsCall pelo invoke do canal', () => {
    expect(preload).toMatch(/holyricsCall: \(i: \{[^}]*\}\) => ipcRenderer\.invoke\('holyrics-call', i\)/)
  })
})

// T4 (faixas juntas por família no celular e no iPad): o palco antigo (o do iPhone) com a linha embaixo
// da barra do mixer, a ordem travada e o grupo sem lápis e sem lixeira; o palco novo recebe o preparo e
// o aparelho; o medidor do grupo remontado (mesmo id, fader novo) é refeito.
describe('palco com as famílias juntas (T4)', () => {
  it('palco antigo: a linha embaixo da barra do mixer, com a frase no EDITAR CANAIS', () => {
    expect(app).toMatch(/import \{ OldFamilyNote \} from '\.\/components\/OldFamilyNote'/)
    expect(app).toMatch(/<OldFamilyNote text=\{oldFamilyNote\} \/>/)
    expect(app).toMatch(/isChannelEditMode \? familyEditNote\(familyDevice\) : familyPreparing \? FAMILY_PREPARING_NOTE : FAMILY_MIXER_NOTE/)
  })

  it('palco antigo: sem arrastar na música com grupos; o grupo sem lápis e sem lixeira', () => {
    expect(app).toMatch(/draggable=\{isChannelEditMode && !familyAssembled\}/)
    expect(app).toMatch(/isChannelEditMode && isGroupChannelId\(ch\.id\) && <div className="channel-edit-overlay" \/>/)
    expect(app).toMatch(/isChannelEditMode && !isGroupChannelId\(ch\.id\) && \(/)
    expect(app).toMatch(/\{!familyAssembled && <GripVertical/)
  })

  it('palco novo: o preparo e o aparelho vão pra vista', () => {
    expect(app).toMatch(/masterVolume, masterMuted, familyPreparing,\s*\}, \{/)
    expect(app).toMatch(/familyDevice,\s*\}\) : null\)/)
  })

  it('o analisador é refeito quando o canal troca de fader com o mesmo id', () => {
    expect(app).toMatch(/analyserFadersRef\.current\[ch\.id\] !== ch\.gainNode/)
    expect(app).toMatch(/analyserFadersRef\.current\[ch\.id\] = ch\.gainNode/)
  })
})

// T5: a música que não abre no aparelho com pouca memória, nos dois palcos e por onde ela entra.
describe('a música grande demais e a que caiu (T5)', () => {
  it('palco antigo: o aviso no lugar dos canais, com o "Tentar abrir" só na que caiu', () => {
    expect(app).toMatch(/\{activeSong\?\.held && \(\s*<HeldSongNotice[^>]*text=\{heldNote\(activeSong\.held\.reason\)\}/)
    expect(app).toMatch(/onRetry=\{activeSong\.held\.reason === 'caiu' \? \(\) => \{ void retryHeldSong\(activeSong\.id\) \} : undefined\}/)
  })

  it('palco novo: o "Tentar abrir" chama o motor com a música atual', () => {
    expect(app).toMatch(/retryHeldSong: \(\) => \{ if \(activeSong\?\.held\) void retryHeldSong\(activeSong\.id\) \}/)
  })

  it('a música nova grande demais: a frase pra Biblioteca, a frase no alto pela separação (sem a do erro) e pelo importar', () => {
    expect(app).toMatch(/return opened \|\| \(tooBig \? TOO_BIG_NOTE : false\)/)
    expect(app).toMatch(/onTooBig: \(\) => \{ tooBig = true; setTooBigOpen\(true\) \}/)
    expect(app).toMatch(/else if \(!tooBig\) setSeparationLoadFailed\(true\)/)
    expect(app).toMatch(/<Toast open=\{tooBigSongs\.length > 0 \|\| tooBigOpen\}[\s\S]{0,200}tone="alert" duration=\{8000\}>\s*\{TOO_BIG_NOTE\}/)
  })
})

// Revisão da feat/juntar-familias, M6: a música guardada sem abrir (held) não toca, então não conta
// nas músicas do mês do Livre; quando ela abre pelo "Tentar abrir", conta.
describe('Livre e a música guardada sem abrir (revisão M6)', () => {
  it('o noteSongOpened só com a música atual que não está guardada', () => {
    expect(app).toMatch(/if \(activeSong && !activeSong\.held\) noteSongOpened\(stageSongKey\(activeSong\), stageSongOpenOpts\(activeSong, new Date\(\)\)\)/)
    expect(app).not.toMatch(/if \(activeSong\) noteSongOpened\(/)
  })
})

// Celular da banda (2026-12-20): as Anotações e o repertório vão pra todo celular conectado.
describe('celular da banda: Anotações e repertório pra todos', () => {
  const call = app.slice(app.indexOf('useLiveSync({'), app.indexOf('}, remoteSessionCode)'))

  it('o HOST_STATE leva as Anotações e o tom de cada música, memorizados (o App renderiza a cada quadro tocando)', () => {
    expect(app).toMatch(/const liveNotes = useMemo\(\(\) => cutLiveNotes\(repertoireNotes\), \[repertoireNotes\]\)/)
    expect(app).toMatch(/const liveSetlist = useMemo\(\(\) => playlist\.map\(\(s\) => s\.name\), \[playlist\]\)/)
    // O tom é o que o palco toca: o original mais o TOM da música.
    expect(app).toMatch(/const liveSetlistKeys = useMemo\(\(\) => playlist\.map\(\(s\) => transposeKeyName\(s\.originalKey \?\? null, s\.pitch \?\? 0\)\), \[playlist\]\)/)
    expect(call).toMatch(/setlist: liveSetlist,/)
    expect(call).toMatch(/setlistKeys: liveSetlistKeys,/)
    expect(call).toMatch(/notes: liveNotes,/)
    // Nenhuma lista montada na hora pros campos novos.
    expect(call).not.toMatch(/setlist(Keys)?: playlist\.map/)
  })

  it('quem escreve as Anotações no palco antigo lê que a banda também vê', () => {
    const at = app.indexOf('data-tour="anotacoes"')
    expect(at).toBeGreaterThan(-1)
    const field = app.slice(at, app.indexOf('Right: Repertoire Horizontal Scroll', at))
    expect(field).toMatch(/value=\{repertoireNotes\}/)
    expect(field).toMatch(/\{NOTES_SHARED_NOTE\}/)
  })

  it('a dica do tour avisa junto do "Fica salvo no seu dispositivo", nos dois palcos', () => {
    expect(app).toMatch(/Fica salvo no seu dispositivo\. \$\{NOTES_SHARED_NOTE\}`/)
    expect(app).toMatch(/A lista do repertório e as Anotações ficam no painel REPERTÓRIOS\. \$\{NOTES_SHARED_NOTE\}`/)
  })

  it('a frase diz quem vê e onde, sem travessão', () => {
    expect(NOTES_SHARED_NOTE).toBe('No Modo Ao Vivo, quem está conectado no celular também vê.')
    expect(NOTES_SHARED_NOTE).not.toContain(TRAVESSAO)
  })
})
