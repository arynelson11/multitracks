# verify-layout: texto cortado e alvos de toque do palco novo

Verificador da T20 (Parte 2). Monta o palco novo (`StageShell`), as duas seções
das Configurações da T19 e o cartão do anúncio da tela inicial (Parte 3) com os dados de `fixture.ts`, a tela da Separação
(2026-12-20) com os de `separacao.ts` e as demais telas, abre no Chrome headless em 8 tamanhos de tela (mais os do celular e
do iPad em pé, nas que abrem neles) e mede o que está na tela. Regra do dono: nenhum texto
encostando na borda ou cortado. Não entra no app e não precisa de dependência
nova: usa o Vite, o React e o Tailwind do repo e o Google Chrome da máquina.

```bash
source ~/.nvm/nvm.sh && nvm use 24
node scripts/verify-layout/run.mjs                                    # rodada inteira (1030 combinações, abaixo)
node scripts/verify-layout/run.mjs --only 1280x800 --estado quebrado  # prova: tem de sair com 1
node scripts/verify-layout/run.mjs --only 390x844 --estado quebrado   # prova da moldura do celular: tem de sair com 1
node scripts/verify-layout/run.mjs --estado tom,compasso --only 1024x768
```

| Opção | O que faz |
|---|---|
| `--only 1280x800[,1440x900]` | só esses tamanhos, pra todos os estados pedidos (padrão: os de cada estado, abaixo) |
| `--estado normal[,tom]` | só esses estados (padrão: todos os normais; `quebrado` é a prova) |
| `--jobs N` | quantos Chrome ao mesmo tempo (padrão 3) |
| `--no-build` | usa a página já montada em `.build/` |

Sem opção, a rodada mede 1030 combinações:

| Grupo | Estados | Tamanhos | Combinações |
|---|---|---|---|
| Palco e Configurações da T19 (`normal` a `compasso` e `config`) | 11 | os 8 | 88 |
| Tela inicial (`inicio` e `inicio-anuncio`) | 2 | os 8, 390x844 e 844x390 | 20 |
| Telas da faixa C (sem o `download-celular`; com os 5 da manutenção, o `teleprompter-letra` e o `teleprompter-cifra`) | 25 | os 8 | 200 |
| Telas da faixa C que abrem no celular (sem os três do Modo Ao Vivo do host, que só existe no computador) | 22 | 390x844 | 22 |
| `download-celular` (só existe no celular) | 1 | 390x844 | 1 |
| Tela da Separação (2026-12-20: `separacao-*`, a tabela está abaixo) | 13 | 17 (`SEPARACAO_SIZES`: os 8, 1180x820, 1366x768, 768x1024, 820x1180, 390x844, 360x640, 320x568, 844x390 e 667x375) | 221 |
| Palco de bolso (2026-12-20: `bolso-*`, em `bolso.ts`: as cinco abas, o pulo contando, EDITAR e compasso, EDITAR CANAIS, faixas por família, o aviso da música que não abre, o Livre, a grade do TOM, o menu FAIXAS e o palco vazio) | 19 | 16 (`BOLSO_SIZES`, já sem as barras do Safari e do Chrome: 430x739, 390x664, 375x553, 360x560, 320x454, 932x380, 844x340, 750x331, 667x325, 800x280, 820x1106, 768x954, 720x800, 1024x690, 1366x650 e 900x600) | 304 |
| A lista da Separação com as miniaturas (`separador-inicio`) | 1 | os mesmos 17 | 17 |
| Em volta dela: a lista vazia, as opções e o andamento | 3 | 7 (`PAGINAS_SEPARADOR_SIZES`) | 21 |
| Biblioteca e Planos (partes 3 a 5: `biblioteca`, `biblioteca-editar`, `biblioteca-excluir`, `biblioteca-carregando`, `biblioteca-vazia`, `planos`, `planos-oferta`, `planos-troca`) | 8 | 5 (`JANELAS_INICIO_SIZES`) | 40 |
| Telas da faixa B (login e Configurações, com o `config-holyrics`) | 11 | 5 (`TELAS_B_SIZES`) | 55 |
| Aviso do palco (v1.4.27: `aviso-nao-abriu`, `AVISOS_PALCO` no `run.mjs`) | 1 | os 8, 390x844 e 844x390 | 10 |
| Faixas juntas por família no palco novo (T4 e T5 de 2026-11-29: `familia`, `familia-editar`, `familia-aviso`, `FAMILIA_PALCO` no `run.mjs`) | 3 | os 8 e 1180x820 | 27 |
| Faixas juntas por família no palco antigo (`familia-antigo`, `familia-aviso-antigo`) | 2 | 390x844 e 844x390 | 4 |

Histórico: 307 até a faixa C; 360 com a faixa D; 389 com as partes 3 a 5 da Parte 3; 411
com a revisão macro delas (a lixeira, a lista carregando e vazia da Biblioteca, o "Trocar de
plano?" com o pé cheio e a tela inicial em 844x390); 429 com a manutenção de 2026-11-27 (`letra-fora`
e `padsnuvem-falha`); 456 com a onda de correção dela (`padsnuvem-salvando`, `padsnuvem-apagando` e
`padsnuvem-apagar-falha`); 466 com a v1.4.27 (`aviso-nao-abriu`; a `biblioteca` passou a ter 9 músicas,
com a preparando e a linha da tela acesa, sem combinação nova); 471 com o `config-holyrics` da v1.4.28, 480 com o `teleprompter-letra` da v1.4.29 e 489 com o `teleprompter-cifra` da v1.4.31 (as duas primeiras não tinham entrado nesta conta); 509 com as faixas juntas por família (T4 de 2026-11-29) e 520 com o aviso da música que não abre (T5), não publicados; 497 com a Separação em tela própria (2026-12-20, não publicado: saem a gaveta do palco, o player de reserva e duas janelas dele; a lista ganha o estado vazio, o andamento e dois tamanhos); 669 com a tela da Separação aberta, em 13 estados e 13
tamanhos (mesma data: a lista com as miniaturas passa a medir nos mesmos, e a janela de publicar solta sai, porque agora
abre pelo caminho de verdade, no `separacao-nuvem`); 726 com mais quatro tamanhos nela (mesma data, quando todo controle passou a ficar à vista em qualquer tela); 1030 com o palco de bolso (mesma data). A prova da moldura
(`--only 390x844 --estado quebrado`) tem de sair com 1: mostra que a página no
iframe do celular também acusa falha.

Demais telas da Parte 3 (faixa C): cada uma tem um estado (lista em
`telasEstados.ts`, telas montadas em `telas.tsx`), medido como o palco, sem a
regra de estrutura.

Em volta da tela da Separação: pelo mesmo mecanismo, os estados `separador-inicio` ("Minhas
separações" com 6 cartões: nomes e artistas longos, uma sem nome, uma com 7 faixas, com e sem a
miniatura da onda), `separador-vazio` (a lista vazia com a frase de erro no topo),
`separador-opcoes` (2, 4 e 6 faixas) e `separador-andamento` (a etapa de frase mais longa),
montados em `pages.tsx` com os dados de `pageFixtures.ts`, só com props (sem Supabase nem motor).
A lista cheia mede nos 17 tamanhos da tela da Separação; as outras três em 1024x740, 1280x800,
1920x1080, 820x1180, 390x844, 320x568 e 844x390 (`PAGINAS_SEPARADOR` no `run.mjs`).

Largura de celular (as faixas B e C e a frente 1b, um jeito só): o Chrome headless não abre
janela abaixo de 500 px, então qualquer tamanho mais estreito que isso roda na
rota `/moldura` do `run.mjs`, uma página mínima com a página do verificador num
iframe do tamanho pedido. O iframe vira a janela dela (`innerWidth`, media
queries e a medida) e é ela quem manda o resultado; a página do verificador não
sabe da moldura.

Sai com `0` quando todas as combinações passam, `1` com qualquer falha (ou
página que não respondeu) e `2` com opção errada. O JSON de cada combinação fica
em `results/<estado>_<LxA>.json`. Outro Chrome: `CHROME=/caminho/do/chrome`.

## Telas da faixa B da Parte 3 (login e Configurações)

Sem `--estado`, a rodada normal também mede 10 estados de 3 telas fora do palco (`telasB.ts` e `TelasBPage.tsx`, Parte 3, faixa B,
não publicado) em 1024x740, 1280x800, 1920x1080, 390x844 (celular) e 844x390 (celular deitado, onde as Configurações cortavam o fim da aba): 50 combinações a mais.

| Estado | O que mostra |
|---|---|
| `login`, `criarconta`, `recuperar` | a tela de entrar nos três modos (`AuthPage`) |
| `novasenha` | Criar nova senha (`NewPasswordPage`) |
| `config-perfil`, `config-geral`, `config-buses`, `config-novidades`, `config-assinatura`, `config-sobre` | as Configurações abertas em cada aba, logadas como admin em "Tudo junto", com nome, e-mail, aparelho de saída e canais compridos e o aviso de atualização |
| `config-holyrics` | a aba Geral no app de computador (o canal do Electron simulado), com a seção Holyrics ligada, o endereço comprido e a resposta mais comprida do teste de conexão (todas as ações faltando e o pedido aberto no Holyrics); o `config-geral` mostra a mesma seção no site, só com a frase |

A conta e as configurações saem de `fakes/` (o `vite.config.ts` troca o `src/hooks/useAuth.ts` e o
`src/contexts/SettingsContext.tsx` do app por elas só neste build; o palco não usa nenhum dos dois).
O contador de separações e o painel da assinatura são os de verdade, sem servidor (mostram o que
mostram sem rede). O 390x844 roda na moldura de celular (acima). `--only` vale também pra essas telas.

```bash
node scripts/verify-layout/run.mjs --estado login,config-geral --only 390x844
```

## A tela da Separação (2026-12-20)

A `SeparationStudio` de verdade, com os botões de verdade: só a sessão é de mentira
(`fakes/useSeparationSession.ts` no lugar do `src/hooks/useSeparationSession.ts`, só neste build),
com os dados de `separacao.ts`, como a de `src/test/separationSession.ts`, mais as ondas. O pior caso
é nome e artista compridos, os nomes e a cor antigos gravados na separação (a tela tem de mostrar os de
hoje) e as seções de nome mais comprido do catálogo. Os painéis, as janelas e o balão abrem pelo toque
no botão da tela. Em todos os estados, cada controle da mesa tem de estar à vista, uma vez e inteiro na
largura da janela (a lista `ALWAYS` de `separacao.ts`; pedido do dono, 2026-12-20): o tamanho em que um
some é reprovado.

| Estado | O que mostra |
|---|---|
| `separacao-seis` | 6 faixas paradas no meio da música, com as seções e LEVAR PRO MULTITRACKS |
| `separacao-oito` | 8 faixas (com o click e a voz guia) tocando em 12/8, o loop ligado na seção, um mudo, um solo, uma faixa baixando e NO REPERTÓRIO |
| `separacao-abrindo` | nenhuma faixa chegou: duração zero, sem BPM, o Play esperando e a frase "Carregando o áudio. A música começa sozinha." |
| `separacao-falhou` | uma faixa que não carregou com o Tentar de novo, uma carregando, uma na fila e "Não salvou, tentar de novo" ao lado do nome |
| `separacao-sem-bpm` | 2 faixas (Voz e Instrumental), ninguém sabe o BPM: a régua em tempo e a posição em traço, com o "Salvando" |
| `separacao-livre` | o Livre no fim da separação: os cadeados de baixar e o anúncio da casa de verdade (`AdSlot`) embaixo das faixas |
| `separacao-guia` | o painel VOZ GUIA com as 43 seções abertas, 12 marcações, a frase de erro e a marcação por atualizar |
| `separacao-bpm` | o painel BPM E CLICK com o click já feito, a frase do pulso pouco claro, a de erro e o 1/16 desligado no Saw |
| `separacao-baixar` | o painel BAIXAR com 8 faixas, uma baixando, e a frase de erro |
| `separacao-nuvem` | a janela Salvar na nuvem aberta pelo painel, como admin, com a capa, a visibilidade global e a frase de erro |
| `separacao-tom` | o balão das 12 notas preso ao botão TOM |
| `separacao-levar` | a janela de levar perguntando, com as 8 tiras e o aviso da voz guia por atualizar |
| `separacao-atualizar` | a mesma janela com a música já no repertório: o click e a voz guia mudaram, com os dois botões compridos no pé |

## Tamanhos e estados

Tamanhos: `1024x740` (a menor tela do palco novo, Ruling T18-altura), `1024x768`,
`1280x760`, `1280x800`, `1440x900` e `1920x1080`, mais duas larguras abaixo de
1024: `900x740` (janela estreitada) e `810x1080` (iPad girado pra retrato). O
palco novo só fica nelas com a música tocando (a troca de palco espera a música
parar, R-25); ali a casca rola de lado (Ruling I2-estreito) e a regra vira
"nada inalcançável": o que passa da borda da casca chega rolando.

| Estado | O que mostra |
|---|---|
| `normal` | tocando no Refrão, sem pulo armado |
| `contando` | pulo armado pro "Refrão Final Estendido", contagem no tempo 2, aviso COMPASSO ASSUMIDO, OFFLINE, HOST ligado e o aviso SAÍDAS |
| `pads` | painel de pads aberto, pad G# tocando |
| `editar` | modo EDITAR (barra de marcar seções), parado |
| `livre` | o convite das seções ("Conhecer os planos", no código, sem plano que use desde a Parte 3) e o aviso SEM CLICK LIDO |
| `selo` | plano Livre parado (os portões de verdade do Livre: seções, e o AUTO travado com o selo LIVRE) com o selo "LIVRE · 3 de 3 músicas este mês" na barra, OFFLINE, HOST ligado e o aviso SAÍDAS (o pior caso da barra; abaixo de 1280 px o selo encurta e o "Playback Studio" sai) |
| `repertorio` | gaveta REPERTÓRIOS aberta com 6 músicas e Anotações |
| `tom` | grade de tons aberta (toque no botão do tom), com "Redefinir detecção de tom" |
| `semtom` | grade aberta sem tom original: semitons em 3 linhas, com "Definir o tom original" ao lado do 0 |
| `compasso` | diálogo do compasso aberto no EDITAR |
| `metronomo` | Metrônomo (Parte 3, faixa C) numa página própria, com uma música que já tem click |
| `padsnuvem` | Pads da nuvem (faixa C) como admin, 3 conjuntos com nome e descrição longos, um em uso |
| `padsnuvem-editar` | o mesmo, renomeando o primeiro conjunto |
| `padsnuvem-falha` | o renomear recusado pelo servidor: a linha aberta com a frase da falha (manutenção 2026-11-27) |
| `padsnuvem-salvando` | o renomear enviando: o "Salvando..." com o giro, os botões desligados e os campos só de leitura |
| `padsnuvem-apagando` | o apagar enviando: o "Apagando..." com o giro |
| `padsnuvem-apagar-falha` | o apagar recusado pelo servidor: a confirmação aberta com a frase da falha |
| `letra` | Letra e cifra (faixa C), aba Letra com a versão sincronizada, artista longo |
| `cifra` | o mesmo, na aba Cifra (linhas longas rolando de lado dentro da área); desde a v1.4.31, com "Procurar a cifra", o "A cifra está em" e o "O palco toca em F." (a música do verificador em E, com o TOM em +1) |
| `letra-fora` | o mesmo, com a música fora do repertório: o aviso em âmbar e o Salvar desligado (manutenção 2026-11-27) |
| `teleprompter` | Teleprompter (faixa C) no "Refrão Final Estendido" com 4 linhas longas de letra |
| `teleprompter-vazio` | Teleprompter sem música e sem seções |
| `teleprompter-letra` | Teleprompter com a letra sincronizada (2026-11-29): o selo da seção, a frase de agora e a próxima, as duas bem compridas (textos sintéticos) |
| `teleprompter-cifra` | Teleprompter na aba Cifra (v1.4.31): uma cifra longa e inventada (39 linhas, a mais comprida com 64 letras, rótulos, tablatura e a linha "Tom:") em E com o TOM em +1, no tamanho em que a linha mais comprida cabe; abaixo do mínimo, a caixa da cifra rola de lado (`data-scroll-reach`, como a casca estreita: o que fica na borda chega rolando) e a página não |
| `novidades` | Novidades (faixa C) com a entrada mais nova do changelog de verdade |
| `atualizacao` | Aviso de atualização (faixa C) do app de computador no Mac ("Versão 1.4.30 já saiu", Baixar) |
| `atualizacao-web` | o aviso do site (service worker com a versão nova esperando, simulado): o texto mais longo (66 caracteres) e o botão Atualizar; é o único que aparece no celular (revisão macro BC, BC3-4) |
| `tour` | Tour (faixa C) no passo com o texto mais longo do app (Atalhos de teclado do palco antigo; revisão macro BC, BC3-4: antes era o do Modo Ao Vivo), com o spotlight num botão no meio da página |
| `tour-centro` | Tour no primeiro passo, sem alvo (balão no meio) |
| `download` | Página de download (faixa C) inteira, no computador Mac (os dois instaladores do Mac em destaque) |
| `download-ajuda` | o mesmo, com a ajuda do Mac aberta (os 4 passos e o comando do Terminal) |
| `download-celular` | a página aberta num iPhone (navegador simulado), o ramo do celular: o guia de instalar no topo, sem o QR code; só em 390x844 (revisão macro BC, BC3-4: o `download` em 390 mede o ramo do computador) |
| `aovivo` | Modo Ao Vivo do host (faixa C) ligado, endereço longo e três aparelhos (um sem IP, um IPv6, um liberado); só existe no computador, então sem 390 |
| `aovivo-cheio` | o mesmo, com a banda inteira conectada (6 aparelhos, 2 liberados): o conteúdo passa da altura e a área rola (revisão macro BC, BC2-I2: com o `justify-center`, o topo do QR ficava acima do começo da rolagem) |
| `aovivo-erro` | o mesmo, com o erro de abrir o servidor |
| `adminlogin` | Login do /admin na web (faixa C) |
| `config` | as duas seções da T19 numa página própria: placa de 2 canais (caindo de 4 ou mais, com avisos) e de 8 canais |
| `inicio` | a tela inicial (`HomeScreen`, Parte 3, partes 3 a 5) no layout do palco: o logo, "Playback Studio", "A plataforma do domingo" e os dois cartões Multitracks e Separação de Faixas, sem anúncio; nos 8 tamanhos, em 390x844 (celular em pé, pela moldura, acima) e em 844x390 (celular deitado) |
| `inicio-anuncio` | a mesma tela com o cartão "O que o Pro faz por você" do `AdSlot` (o de verdade, no Livre e parado) no `ad` da `HomeScreen`, embaixo dos dois cartões (até 448 px); nos 8 tamanhos, em 390x844 e em 844x390 (era o `inicio` da frente 1b, que media o cartão sobre duas caixas no lugar dos botões) |
| `biblioteca` | a Biblioteca na Nuvem (Parte 3, `LibraryView` solta, em `pages.tsx`) com 9 músicas de pior caso (`pageFixtures.ts`: nome e artista longos, uma em cada estado do baixar, o andamento mais longo com a linha da tela acesa, a preparando (v1.4.27), uma sem artista, tom nem BPM, uma do admin com editar e excluir e uma excluindo); em 1024x740, 1280x800, 1920x1080, 390x844 e 844x390 (`JANELAS_INICIO` no `run.mjs`) |
| `biblioteca-editar` | a mesma, com a edição aberta na primeira música (valores longos, a capa escolhida com nome longo e o erro do BPM inválido); nos mesmos 5 tamanhos |
| `biblioteca-excluir` | a mesma, com a lixeira aberta por cima ("Excluir da nuvem?", segunda janela `size="sm"`): o texto de antes com um nome de 80 caracteres, Cancelar e Excluir; nos mesmos 5 tamanhos |
| `biblioteca-carregando` | a Biblioteca carregando a lista (o ícone girando e "Carregando a biblioteca..."), sem músicas; nos mesmos 5 tamanhos |
| `biblioteca-vazia` | a aba Minhas Músicas vazia ("Nenhuma música pessoal encontrada.", com a nuvem) e "0 músicas exibidas"; nos mesmos 5 tamanhos |
| `planos` | os Planos (Parte 3, `PricingView` solta, em `pages.tsx`) de quem já paga: a linha da troca, o Pro Mensal como plano atual (desligado) e o aviso "Abrimos o pagamento no seu navegador..." no pé; nos mesmos 5 tamanhos da Biblioteca |
| `planos-oferta` | os Planos no Livre com a janela do primeiro mês aberta (R$ 24,90 e R$ 59,90 nos mensais, com o "Depois..."), o Studio Mensal em "Processando..." e a frase de erro de rede no pé; nos mesmos 5 tamanhos |
| `planos-troca` | quem já paga com o "Trocar de plano?" aberto por cima (pro Studio Anual, o preço mais longo) e o pé dos Planos com os três avisos juntos (o pagamento no navegador, a oferta que terminou e o erro de rede), o caso mais apertado da janela; nos mesmos 5 tamanhos, com o 844x390 |
| `familia` | as faixas juntas por família no palco novo (T4 de 2026-11-29), tocando: Click, Guia e os 7 grupos no plural (o grupo Guitarras mudo) com a linha "Faixas juntas por família pra caber na memória deste aparelho." em cima dos canais; nos 8 tamanhos e em 1180x820 (iPad Air deitado) |
| `familia-editar` | o EDITAR CANAIS dela, parado: a frase mais comprida ("Neste aparelho as faixas ficam juntas por família...") no lugar da linha, sem alça, o grupo sem lápis e sem lixeira e o Click e a Guia com os dois; nos mesmos 9 tamanhos |
| `familia-antigo` | as três linhas do palco antigo (o do iPhone) embaixo da barra do mixer, no componente de verdade (`OldFamilyNote`): a do mixer, a do preparo ("Preparando as multitracks...") e a frase do EDITAR CANAIS; em 390x844 e 844x390 |
| `familia-aviso` | a música atual guardada sem abrir no aparelho com pouca memória (T5): o aviso âmbar "Essa música não coube na memória deste aparelho da última vez." e o "Tentar abrir" no lugar dos canais do mixer, parado; nos 9 tamanhos do `familia` |
| `familia-aviso-antigo` | os dois avisos (o da que caiu, com o "Tentar abrir", e o da grande demais) no lugar da fileira de canais do palco antigo, ao lado da coluna do PRINCIPAL, no componente de verdade (`HeldSongNotice`); em 390x844 e 844x390 |
| `aviso-nao-abriu` | a frase do palco da música que não terminou de abrir e saiu do repertório (v1.4.27), no `Toast` âmbar do alto, com o nome mais comprido que o repertório guarda ("artista - música"); nos 8 tamanhos, em 390x844 e em 844x390 (o celular fica no palco antigo, e a frase vale nos dois) |
| `quebrado` | prova: o palco normal com um botão de largura fixa e texto longo e um caso pra cada ramo das regras (18 falhas: uma por ramo; o texto acima do começo da rolagem cai em duas, na regra do texto cortado e na de nada acima do topo de uma área que rola, da revisão macro BC; as duas da casca que rola de lado e do aviso SAÍDAS em cima do ONLINE vêm do palco de mentira, da frente 1b) |

O fixture é o pior caso de texto: 14 canais com os nomes organizados mais
longos da Parte 1 ("Percussão Dedilhado Ambiente"), 9 seções (uma "Refrão
Final Estendido"), música, artista e repertório com nomes longos. As ações não
fazem nada e o relógio fica parado na contagem (tempo 2). Antes de medir, a
página confere que o estado montou (a grade aberta, o painel na tela, o balão
da contagem mostrando 2); se não montou, a combinação sai como erro, nunca
como aprovada.

## Regras (check.ts)

Para todo elemento com texto próprio que está na tela:

- **(a) cortado**: o texto não passa da própria caixa (`scrollWidth` e
  `scrollHeight` contra `clientWidth` e `clientHeight` quando o `overflow` não é
  `visible`) nem de nenhum contêiner que corta na cadeia de blocos que o contêm
  (`overflow` hidden ou clip; numa rolagem, o que fica antes do começo não chega
  rolando). Numa fileira que rola de lado (botoeira, mixer), nada pela metade na
  borda com ela parada (Ruling T10-rolagem); o que está todo fora chega rolando.
  Dentro de um contêiner que rola na vertical, o que fica embaixo chega rolando;
  quem barra a área do palco rolando é a regra de estrutura. A caixa que emoldura o texto (selo, botão, aviso PRÓXIMA) também
  não pode ser cortada, nem a caixa do botão só de ícone (o X do aviso PRÓXIMA,
  a lixeira, o Metrônomo), que não tem texto próprio. A casca que rola de lado
  na tela estreita (`data-scroll-reach`) não acusa o que fica pela metade na
  borda dela: chega rolando. Na vertical conta a tinta das letras (medida no canvas
  com a fonte do elemento), não a caixa da linha.
- **(b) encostando**: em `button`, `[role=button]`, `[role=radio]` e selos
  (caixa visível de até 40 px de altura), o texto fica a 4 px ou mais das
  bordas na horizontal, medido na caixa que se vê mais perto do texto (o botão,
  quando ele não tem fundo próprio). Em caixa maior (célula, painel), o texto
  não sai dela.
- **(c) toque**: `button`, `[role=button]`, `[role=radio]`, `input` e `select`
  com 44x44 px. Exceções aceitas: M/S do mixer (`data-touch-exception="ms"`) com
  32x30 px, e bloco estreito da onda (`data-narrow`, Ruling T9-estreito) só na
  largura. Controle `inert` ou com `pointer-events: none` não é alvo.
- **(d) rolagem**: a página não rola de lado.
- **estrutura** (só no palco, arquitetura D do plano): as faixas (barra do app,
  transporte, onda, botoeira, faixa do meio, mixer) na mesma ordem e sem uma
  por cima da outra em qualquer largura, o nome do repertório ao lado de
  "MÚSICA 3 DE 6" só a partir de 1700 px e a área do palco (`[data-stage-scroll]`)
  sem rolar na vertical. Folga só no `editar` e no `compasso`, até 38 px (a T18
  aceitou o EDITAR rolar em tela baixa; na v1.4.20, 38 px em 1024x740 com o
  mixer no mínimo de 200 px no EDITAR); ao vivo, nada. Abaixo de 1024 px a
  barra da rolagem de lado da casca soma na folga. A partir de 1024 px a casca
  (`[data-stage-hscroll]`) não rola de lado: a barra do app inteira cabe, com
  OFFLINE, HOST, o aviso SAÍDAS e o selo do Livre (Parte 3; a regra (a) não vê
  isso, porque a casca que rola de lado não acusa o que passa da borda). O
  aviso SAÍDAS, que fica por cima da barra, não cobre o selo ONLINE, o selo do
  Livre nem o menu. Vale pra cada `[data-stage-shell]` da página (a prova tem
  um palco de mentira).

- **estrutura da Separação** (só nos `separacao-*`, `separacaoStructure` em `separacao.ts`): a barra, as
  lentes, as faixas, o anúncio, as teclas e a barra do celular na ordem, sem uma por cima da outra e sem
  passar do fim da janela; pelo menos uma faixa inteira à vista embaixo da régua; o nome, o volume e os
  botões dentro do cabeçalho da faixa deles; o painel, as janelas e o balão inteiros na tela, e o corpo do
  painel com 96 px ou mais pra rolar.

- **estrutura do palco de bolso** (só nos `bolso-*`, `bolsoStructure` em `bolso.ts`): tudo que está na lista
  `ALWAYS` à vista, em todo tamanho e em toda aba; as partes fixas (barra, música, AGORA, abas, parte aberta e
  pé) sem uma por cima da outra e dentro da janela; e pelo menos 110 px pra parte aberta (90 em 320 px de
  largura, 100 no Android deitado). Em 320 px, os sete botões do transporte passam com 40x48; com
  menos de 320 px de altura (Android deitado), as abas passam com 36.

Não usa `elementFromPoint`: o que está por cima de quê não é medido, então as
etiquetas PRÓXIMA, REPETE e LOOP da onda (`pointer-events-none`) não mudam nada.

## Lendo uma falha

```
[FALHA] contando 1280x760: 1
  (cortado) div[data-stage-scroll] > main[aria-label="Palco"] > section[aria-label="Transporte"] > div:nth-of-type(3) > div[data-next-pill] "PRÓXIMA"
      a caixa do texto passa 3.1px da borda de cima de div#root > div[data-stage-shell] > div[data-stage-scroll], antes do começo da rolagem (overflow-y auto)
```

Tipo da regra, caminho do elemento (até 5 níveis, pelos `data-*`, `role`,
`aria-label` e `title`), o texto e as medidas. Esse exemplo é da primeira rodada
(aviso COMPASSO ASSUMIDO quebrando linha no PRÓXIMA em 1280 px), corrigido na
própria T20.

## Rede local: a tela da banda (`scripts/verify-lan`)

O celular da banda abre o app pelo computador, em `http://<IP da rede local>:<porta>` (o express de
`electron/main.ts` serve o mesmo `dist/`). Esse endereço não é contexto seguro: lá não existem
`crypto.randomUUID`, service worker e outras APIs. Este verificador e o vitest rodam em `localhost`,
que é contexto seguro, então um erro que só acontece fora dele passa pelos dois (revisão do item 4 da
manutenção, C1: a tela da banda ficou em branco). Por isso há uma verificação à parte:

```bash
source ~/.nvm/nvm.sh && nvm use 24
node scripts/verify-lan/run.mjs              # monta o build de computador (DESKTOP=1 npx vite build) e abre
node scripts/verify-lan/run.mjs --no-build   # usa o dist/ que já está lá
```

- Acha um IPv4 da rede local da máquina (10.x, 172.16 a 31.x ou 192.168.x, por
  `os.networkInterfaces`); sem rede local, sai com 1 e diz isso.
- Serve o `dist/` nesse IP como o express do app (arquivo ou `index.html`) e abre no Chrome
  headless. A página entra como a tela da banda (`isFollowerLAN` do `useLiveSync`), sem líder: fica
  em "Reconectando", e isso basta.
- Antes do app, um script anota os erros soltos (os "Uncaught" do console, inclusive em promessa).
  Passa quando a tela da banda (`[data-follower-view]` no `#root`) monta e nenhum erro solto
  aparece; também confere que a página abriu fora de contexto seguro (senão a medida não vale).
- Entra no portão de toda onda que mexe no que carrega com o app (o pacote principal) e no da
  junção de cada versão.
- No portão da junção de cada versão, rode com o `.env` da versão na raiz (o mesmo do app que vai
  sair): sem ele o Supabase não nasce no build e um erro que só aparece com ele não é medido.
- O que fica de fora: sem líder, o que só aparece com o `HOST_STATE` (música, seção, letra) não é
  medido, e um erro solto que aparece mais de 1,5 s depois de a tela montar não entra.
- No Windows, o `npx` do build roda pelo shell (`shell: true` só lá) e o Chrome vem da variável
  `CHROME` (o padrão é o caminho do Mac).

## Como funciona

- `vite.config.ts`: raiz nesta pasta, `@vitejs/plugin-react` e
  `@tailwindcss/vite`, saída em `.build/`. Só neste build o `src/index.css`
  ganha um `@source "."` (a pasta `src/`), pra o Tailwind gerar as classes dos
  componentes como no app.
- `run.mjs`: monta a página, sobe um servidor local e abre um Chrome headless
  (`--headless=new`) por combinação. O `--window-size` do headless novo é o da
  janela e a área da página sai menor: uma página mínima mede a diferença uma
  vez e cada combinação confere que a área ficou no tamanho pedido.
- `fakes/`: o que este build troca do app (a conta, as configurações e a sessão da Separação), pela
  lista `FAKES` do `vite.config.ts`.
- `main.tsx` monta o estado, abre o que é estado da casca (grade de tons,
  compasso) com um toque de ponteiro, confere o estado e chama o `check.ts`,
  que espera as fontes e as medidas dos componentes, mede e manda o resultado
  por POST.
