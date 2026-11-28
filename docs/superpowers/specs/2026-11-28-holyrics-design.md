# Integração com o Holyrics (o palco comanda a letra)

Data: 2026-11-28. Situação: desenho curto para aprovação do dono. Urgência: o dono quer testar no culto de 2026-11-29, no computador da igreja. Base de código: a v1.4.27 (publicada hoje); sai como v1.4.28. Pesquisa: `~/playback-studio-work/fila-nova/recon-holyrics.md`; documentação da API: https://github.com/holyrics/API-Server (README lido em 2026-11-28).

## Por que
O dono pediu a integração na frente da fila (2026-11-28) pra testar amanhã. Hoje o operador do Playback Studio troca de música e de seção no app, e o operador do Holyrics passa a letra na mão, atrás. Com a integração, a letra acompanha o palco.

## Decidido pelo dono (2026-11-28)
- **Abordagem A:** o Playback Studio manda; o Holyrics segue. Trocar a música no app faz o Holyrics mostrar a letra dela; a música entrando numa seção faz o Holyrics ir pro slide dessa seção.
- Instalar o Holyrics no Mac do dono pra testar antes do culto (feito: ~/Applications/Holyrics, versão 2.20).

## O que a pessoa vê
- **Configurações > Holyrics** (só no app de computador; no site aparece "A integração com o Holyrics funciona no app de computador."):
  - chave "Ligar ao Holyrics" (desligada por padrão);
  - "Endereço do Holyrics" (padrão `127.0.0.1:8091`, pra quando o Holyrics roda no mesmo computador; outro computador da rede usa o IP dele);
  - "Código de acesso" (o token criado no Holyrics), num campo que esconde o texto;
  - botão "Testar conexão", com a resposta em palavras simples: "Conectado ao Holyrics.", "O Holyrics não respondeu nesse endereço. Confira se ele está aberto e com o API Server ligado.", "O código de acesso não foi aceito.", ou "Falta permissão no código de acesso: <ações>.".
- **No culto:**
  - quando a música começa a tocar (o PLAY, o AUTO ou a troca tocando), o Holyrics abre a letra dela, buscada pelo nome;
  - quando a música entra numa seção (Intro, Verso, Pré, Refrão, Ponte, Final), o Holyrics vai pro slide dessa seção, 1 segundo antes de ela começar, pra igreja ler a tempo;
  - sem letra com o mesmo nome no Holyrics, ou sem slide com a seção, nada acontece lá, e o operador do Holyrics passa como sempre.
- **Nada muda no palco.** Se o Holyrics estiver fechado, travado ou fora da rede, o palco toca igual: sem aviso por cima, sem travar e sem espera. O estado aparece só nas Configurações ("Conectado" ou o último erro).

## Como funciona (decidido pelo coordenador)
- **Só no app de computador.** O pedido vai pelo processo principal do Electron (a página não fala direto com o Holyrics: o navegador bloqueia por CORS). Um canal novo `holyrics:call(acao, dados)` que:
  - só aceita endereço de rede local (127.x, localhost, 10.x, 192.168.x, 172.16 a 172.31) e porta numérica;
  - só aceita as ações usadas aqui: `GetTokenInfo`, `CheckPermissions`, `SearchLyrics`, `ShowLyrics`, `GetCurrentPresentation`, `ActionGoToIndex`, `ActionGoToSlideDescription`, `GetSlideDescriptions`;
  - faz `POST http://<endereço>/api/<ação>?token=<código>` com JSON, prazo de 1,5 s, e devolve `{ ok, data }` ou `{ ok: false, erro }`;
  - nunca grava o código em log.
- **O código de acesso** fica só neste computador, nas configurações locais do app. Não vai pra nuvem.
- **A letra:** `SearchLyrics` com o nome da música (sem o artista). Vence o título igual (sem acento, sem caixa e sem pontuação); sem título igual, nada abre (não abre letra errada). Depois, `ShowLyrics` com o id.
- **O slide da seção:**
  - com a apresentação aberta, `GetCurrentPresentation` com `include_slides` (Holyrics 2.21 ou mais novo) dá os slides e a descrição de cada um;
  - a N-ésima vez que a seção aparece na música do Playback Studio vai pro começo do N-ésimo bloco de slides com a descrição equivalente; sem o N-ésimo bloco, vai pro primeiro; o pulo é por `ActionGoToIndex`;
  - no Holyrics mais antigo (sem `include_slides`), cai no `ActionGoToSlideDescription` pelo nome;
  - a equivalência dos nomes usa o nome e as `aliases` do `GetSlideDescriptions`, e uma tabela português/inglês: Intro = Intro; Verso = Verse, Estrofe; Pré = Pre-Chorus, Pré-refrão; Refrão = Chorus, Coro; Ponte = Bridge; Final = Ending, Outro, Final. Sem acento e sem caixa, com o número do fim ignorado ("Verso 2" = "Verso").
- **Quando manda:** a música começando a tocar e cada início de seção (1 s antes, pela posição na música, só tocando). O pulo agendado de seção manda pro slide da seção de destino quando o pulo acontece. Pausa, parada e pré-contagem não mandam nada.
- **Pra quem:** todos os planos, por enquanto (decisão de plano fica pro dono depois do teste).

## Anti-objetivos
- Mexer no áudio, no relógio ou na troca de seção do palco. A integração só escuta.
- Abrir letra errada: na dúvida, não abre.
- Tela por cima, aviso no palco, espera ou travamento quando o Holyrics falha.
- Mandar o código de acesso pra fora deste computador.

## Restrições
- Electron roda de `file://`; nada de caminho "/" absoluto novo em `src/`; nada de `alert`, `confirm` ou `prompt`; português do Brasil, sem travessão.
- TDD: a equivalência dos nomes, a escolha do slide (N-ésimo bloco), o título igual, o canal do Electron (endereço, ações, prazo) e o fail-safe, com testes. Um Holyrics simulado nos testes.
- O verify-pitch e o section-jump iguais (o palco não muda).
- `PLAYBACK_STUDIO_FATOS.md` e `DESIGN_SYSTEM.md` no mesmo passo.
- Teste de verdade antes de publicar: com o Holyrics deste Mac.

## Abordagens consideradas
1. **A, pela API local (escolhida pelo dono).** Grátis pro cliente, sem programa a mais, só no app de computador.
2. **C, o Holyrics escolhe a música e o Playback Studio segue.** Fica pra depois, se o dono pedir.
3. **MIDI** (como o MultiTracks e o Prime). Pede porta MIDI virtual e configurar notas no Holyrics; o app não tem MIDI hoje.

## Deixado pro construtor
O desenho da seção nas Configurações (com o kit de hoje), onde o estado aparece, e como a lista de slides é guardada entre uma seção e outra (uma leitura por música).

## O que o dono faz amanhã na igreja
No Holyrics: Arquivo > Configurações > API Server > ligar o "Local" e anotar a porta; em "Gerenciar permissões", criar um código de acesso com as ações acima. No Playback Studio: Configurações > Holyrics > ligar, endereço, código e "Testar conexão".
