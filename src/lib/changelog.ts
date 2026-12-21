// Histórico de novidades do app. A cada release, adicione uma entrada no topo.
// A `version` mais recente (primeira do array) é comparada com a última vista
// pelo usuário (localStorage) pra decidir se mostra o popup de novidades.

export interface ChangelogEntry {
  version: string;        // ex: '1.1.0'
  date: string;           // ISO ex: '2026-06-13'
  title: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.4.36',
    date: '2026-12-21',
    title: 'Correções na Separação e na Biblioteca',
    items: [
      'Se a separação falhar no meio do caminho, ela volta pra sua conta do mês.',
      'A tela de andamento não fica mais presa quando a separação demora demais.',
      'A lista da Biblioteca não volta mais desatualizada, nem com a música que você acabou de excluir.',
      'Salvar na nuvem agora leva as seções marcadas, e elas aparecem no palco de quem baixar a música.',
    ],
  },
  {
    version: '1.4.35',
    date: '2026-12-21',
    title: 'O palco novo no celular e no iPad',
    items: [
      'O palco do Multitracks ganhou o visual novo também no celular, em pé e deitado, e no iPad em pé.',
      'O Play, o volume PRINCIPAL, o TOM, a seção de agora e a próxima ficam sempre à vista, em qualquer tela.',
      'No celular, Seções, Mixer, Repertório, Pads e Letra viraram abas, e o app abre na última que você usou.',
      'Tocar numa seção no celular agora arma: ela termina, conta no click e entra no 1, como no computador.',
      'A letra e a cifra, já no tom que está tocando, aparecem com o transporte embaixo.',
      'Prefere o palco de antes? Escolha em Configurações > Geral > Palco.',
    ],
  },
  {
    version: '1.4.34',
    date: '2026-12-20',
    title: 'A Separação e o celular da banda de cara nova',
    items: [
      'A Separação ganhou uma tela só dela: cada instrumento na sua faixa, com a onda, o volume, o pan, o mudo e o solo, no computador, no iPad e no celular.',
      'Repita um trecho, marque as seções e crie o click e a voz guia sem sair da tela.',
      'A música separada só vai pro repertório quando você apertar LEVAR PRO MULTITRACKS, e as seções marcadas vão junto.',
      'O celular da banda ganhou o layout do palco, e todo mundo conectado vê o repertório e as suas Anotações, mesmo sem controlar.',
      'Se a internet cair no meio de uma separação, ela não se perde mais: a tela volta a acompanhar sozinha.',
      'Baixar em WAV agora entrega um WAV de verdade, que abre em qualquer programa de gravação.',
    ],
  },
  {
    version: '1.4.33',
    date: '2026-12-11',
    title: 'Músicas grandes no celular e no iPad',
    items: [
      'No celular e no iPad, a música que não cabe na memória abre com as faixas juntas por família.',
      'As faixas originais e a mistura delas continuam guardadas. No computador nada muda.',
      'Se a música for grande demais pro aparelho, aparece um aviso em vez de travar.',
    ],
  },
  {
    version: '1.4.32',
    date: '2026-12-11',
    title: 'Click sem susto e renomear pela lista',
    items: [
      'O click com o som Saw voltou a funcionar: o Saw não tem 1/16, e essa opção aparece desligada.',
      'Se o click não entrar na música, o Metrônomo avisa e fica aberto pra você tentar de novo.',
      'Cada música do repertório ganhou um lápis pra renomear, aberta ou não.',
    ],
  },
  {
    version: '1.4.31',
    date: '2026-11-29',
    title: 'A cifra no tom da banda',
    items: [
      'Na Letra e cifra, o botão Procurar a cifra abre a busca no navegador; é só copiar e colar.',
      'A cifra muda junto com o TOM do palco, no celular da banda e no teleprompter.',
      'O teleprompter ganhou a escolha entre Letra e Cifra.',
      'A letra e a cifra salvas continuam lá quando a música sai do repertório e volta pela Biblioteca.',
    ],
  },
  {
    version: '1.4.30',
    date: '2026-11-29',
    title: 'Letra no tempo da sua multitrack',
    items: [
      'Na Letra e cifra, a letra sincronizada ganhou o ajuste de tempo: escreva quando a voz começa a 1ª frase, ou use os botões de meio segundo.',
      'O ajuste vale pro celular da banda, pro teleprompter e pro Holyrics.',
    ],
  },
  {
    version: '1.4.29',
    date: '2026-11-29',
    title: 'O Holyrics no tempo do playback',
    items: [
      'O Holyrics troca o slide na hora em que cada frase é cantada, guiado pela letra sincronizada da música.',
      'Se a letra for fechada no Holyrics, ela volta no próximo PLAY, sem tirar da tela um versículo ou aviso.',
      'Sem letra sincronizada, o Holyrics segue pelas seções da música, como antes.',
      'O teleprompter mostra a frase que está sendo cantada e a próxima, pela letra sincronizada da música.',
    ],
  },
  {
    version: '1.4.28',
    date: '2026-11-28',
    title: 'Integração com o Holyrics',
    items: [
      'No app de computador, o Playback Studio pode comandar o Holyrics: quando a música começa a tocar, a letra dela abre no Holyrics.',
      'Quando a música entra numa seção, como Verso, Refrão ou Ponte, o Holyrics vai pro slide dela um segundo antes.',
      'Ligue em Configurações, na parte do Holyrics, com o endereço e o código de acesso, e confira no Testar conexão.',
    ],
  },
  {
    version: '1.4.27',
    date: '2026-11-28',
    title: 'Baixar mais firme no celular e no iPad',
    items: [
      'O baixar da Biblioteca continua de onde parou quando a internet falha e tenta de novo a faixa que caiu.',
      'No celular e no iPad, a tela fica acesa enquanto a música baixa.',
      'A Biblioteca mostra o preparo das multitracks enquanto a música abre e só marca ADICIONADA quando ela abrir de verdade.',
      'Se a página recarregar no meio de uma música que não terminou de abrir, ela não tenta abrir de novo sozinha e o palco avisa.',
      'Abrir uma música enquanto o repertório ainda está carregando não tira mais as outras do repertório.',
    ],
  },
  {
    version: '1.4.26',
    date: '2026-11-28',
    title: 'A separação abre direto no palco',
    items: [
      'A música separada abre direto no palco, com baixar, salvar na nuvem, voz guia, BPM e SYNC no painel Separação.',
      'A tela inicial, a Biblioteca, os Planos e as Minhas separações ficam com a cara do palco.',
      'A Biblioteca agora avisa o que aconteceu: falta de espaço, internet que caiu no meio do download ou música que não ficou guardada no aparelho.',
      'No iPad, abrir uma separação no palco usa bem menos memória.',
      'Com uma janela aberta no palco antigo, o teclado não mexe mais na música por baixo dela.',
    ],
  },
  {
    version: '1.4.25',
    date: '2026-11-27',
    title: 'O app inteiro com a cara do palco',
    items: [
      'O app inteiro fica com a cara do palco novo: o login, as Configurações, o Metrônomo, os pads, a letra e cifra, o teleprompter, as novidades e a página de download.',
      'Nada sai cortado: nomes compridos e o endereço do Modo Ao Vivo quebram linha, e a letra comprida rola no teleprompter.',
      'No app de computador, a banda acha o QR Code mesmo com muitos celulares conectados: a janela do Modo Ao Vivo rola até ele.',
      'O que você digitou não se perde sem querer: com a letra ou a cifra sem salvar, a janela só fecha pelo X.',
      'Mais rápido pelo teclado: o Esc fecha o Metrônomo, os pads, a letra e as novidades, e as abas das Configurações andam com as setas.',
    ],
  },
  {
    version: '1.4.24',
    date: '2026-11-21',
    title: 'Livre com o palco completo',
    items: [
      'No Livre, o palco agora funciona completo, uma música por vez, com seções, troca de tom, click e voz guia, em até 3 músicas diferentes por mês.',
      'No Livre, são 3 separações por mês, em 4 ou 6 faixas.',
      'No Livre, o Modo Ao Vivo do app de computador funciona 10 minutos por dia, com 1 celular da banda no controle (os outros acompanham).',
      'Quando o Livre chega num limite, o primeiro mês do Pro sai por R$ 24,90 e o do Studio por R$ 59,90, por 48 horas, na primeira assinatura. Depois, o preço normal.',
      'A janela de novidades agora espera a música parar pra aparecer.',
    ],
  },
  {
    version: '1.4.23',
    date: '2026-11-19',
    title: 'Pagamento do Studio Mensal',
    items: [
      'A página de pagamento agora mostra o nome do plano de um jeito mais curto, como Pro Mensal ou Studio Anual.',
      'A assinatura do Studio Mensal agora abre a página de pagamento sem erro.',
    ],
  },
  {
    version: '1.4.22',
    date: '2026-11-19',
    title: 'Seu plano continua sem internet',
    items: [
      'Quem assina continua com o plano no app de computador mesmo sem internet.',
      'Vale até o fim do período pago ou até 30 dias sem conectar, o que vier antes.',
      'Pra renovar esse prazo, é só abrir o app com internet de vez em quando.',
      'O painel da equipe agora mostra os números de cadastros e assinaturas.',
    ],
  },
  {
    version: '1.4.21',
    date: '2026-11-19',
    title: 'Cores no mixer, agulha e onda no palco novo',
    items: [
      'No mixer, Soprano, Contralto, Tenor, Barítono e Mezzo agora aparecem com a cor das vozes.',
      'Strings, Cordas, Orquestra e FX agora aparecem com a cor do teclado.',
      'No palco novo, dá pra pegar a agulha e arrastar pra qualquer ponto da música.',
      'Com a música tocando, ela só pula pro ponto novo quando você solta a agulha.',
      'A onda grande do palco novo mostra a música inteira, desde o primeiro som.',
      'Numa música muito grande, a onda pode levar alguns segundos pra aparecer.',
    ],
  },
  {
    version: '1.4.20',
    date: '2026-11-19',
    title: 'Palco novo como padrão e ajustes do palco',
    items: [
      'O palco novo agora é o padrão. Quem prefere o de sempre escolhe Antigo em Configurações > Geral > Palco, e a escolha fica guardada.',
      'Em telas menores que 1024 x 740, o app continua no palco de sempre.',
      'O click que o app gera sozinho nunca sai no PA. Ele só aparece no palco novo, com as saídas separadas.',
      'Quem mandava o click pro fone girando o pan agora vai direto pra saída Click e Guia separados.',
      'Abriu a v1.4.19 usando esse truque do pan? Escolha Click e Guia separados em Configurações > Geral > Saídas de áudio.',
      'Passar pra próxima com FADE, buscar outro ponto e voltar no LOOP agora sai limpo, sem estouro e sem som sobreposto.',
      'Com a música tocando, a régua da onda só muda de lugar se você arrastar. E o COMEÇO arma o pulo, com a contagem no click, como uma seção.',
      'Renomear a música e criar metrônomo infinito agora funcionam no app de computador.',
      'No palco novo, o TOM também define o tom original da música, como no palco de sempre.',
      'Marcadores e letra agora são gravados sempre na música certa.',
    ],
  },
  {
    version: '1.4.19',
    date: '2026-11-18',
    title: 'Palco novo como opção e saídas separadas',
    items: [
      'O palco novo chegou como opção. Pra ligar, vá em Configurações > Geral > Palco e escolha Novo. Vale quando a música parar.',
      'O palco de sempre continua sendo o padrão, e dá pra voltar pra ele no mesmo lugar.',
      'No palco novo, a seção que você escolhe com a música tocando entra no 1 do compasso, com a contagem no click e sem parar a música.',
      'Saídas separadas: o Click e a Guia podem ir só pro fone, com a música no PA. Fica em Configurações > Geral e vale nos dois palcos.',
      'Quem usava o pan automático já começa com o Click e a Guia separados.',
      'Música sem click ganha um click gerado sozinho, nos planos pagos, quando o app tem certeza do tempo.',
      'Com o Click no mudo, a pré-contagem também fica muda.',
    ],
  },
  {
    version: '1.4.18',
    date: '2026-11-17',
    title: 'Cancele pelo app e cota que renova todo mês',
    items: [
      'Agora você cancela a assinatura sozinho, em Configurações > Assinatura, no botão Cancelar assinatura.',
      'Cancelou? Nada mais é cobrado e você continua com o plano até o fim do período já pago. Seus arquivos não somem.',
      'Na primeira assinatura da conta, cancelar em até 7 dias devolve o valor inteiro no cartão e a conta volta pro Livre na hora.',
      'As separações do plano voltam a zero todo dia 1º, no horário de Brasília. A aba Assinatura mostra quantas você já usou no mês.',
      'No plano mensal, o app avisa quando faltam 3 dias para a assinatura vencer.',
      'Conta bloqueada agora tem uma tela própria, onde dá pra ver a assinatura, cancelar ou sair.',
      'Para a equipe do Playback Studio: um painel de administração novo, dentro do app.',
    ],
  },
  {
    version: '1.4.17',
    date: '2026-11-16',
    title: 'Site mais fácil de achar e nova senha',
    items: [
      'O app não pede mais o microfone ao abrir. O pedido só pode aparecer na hora de escolher a saída de áudio nas Configurações.',
      'Esqueceu a senha? O link do e-mail agora abre uma tela pra você criar a senha nova.',
      'O site ficou mais fácil de achar no Google e os textos foram atualizados.',
      'Quem recebe o link do site no WhatsApp vê uma prévia com a logo e a descrição do Playback Studio.',
    ],
  },
  {
    version: '1.4.16',
    date: '2026-11-16',
    title: 'Troca de tom ainda melhor',
    items: [
      'Loop de seção e salto tocando sem tropeço: a música volta na hora, junto com o click.',
      'Transpor não deixa mais a VS mais alta que o click.',
      'Click chamado Metronome também fica fora da troca de tom e no lado certo do pan.',
      'A correção de voz só age nos canais de voz e backing; guitarras, violões e teclados transpostos mantêm a definição.',
      'Tom escrito em solfejo (Dó, Ré, Lá m, Sib...) é reconhecido.',
    ],
  },
  {
    version: '1.4.15',
    date: '2026-11-16',
    title: 'Canais organizados e linguagem visual nova',
    items: [
      'Os canais agora aparecem com nomes organizados (Click, Guia, Bateria, Baixo, Violão, Guitarra, Teclado...), na ordem padrão e com cor por família.',
      'Se a ordem de alguma música mudou, é só arrastar de novo no EDITAR CANAIS: o app guarda a sua.',
      'No EDITAR CANAIS, o lápis de cada canal deixa renomear e escolher o papel: Click, Guia ou Normal.',
      'Click e Guia continuam tocando quando você aperta Solo em outro canal.',
      'A lixeira do canal pede um segundo toque, pra não apagar sem querer no meio da música.',
    ],
  },
  {
    version: '1.4.14',
    date: '2026-11-15',
    title: 'Troca de tom corrigida',
    items: [
      'Trocar o tom não atrasa mais o click: click, guia e instrumentos continuam juntos no tempo.',
      'Voltar pro tom original devolve o som normal, e trocar de novo não deixa mais tudo mudo.',
      'Instrumentos transpostos com mais definição: a correção de voz agora só age nas faixas de voz.',
      'Tom escrito como Bb, Eb, Am ou F#m é reconhecido. Click chamado Metrônomo, com acento, fica fora da troca de tom.',
    ],
  },
  {
    version: '1.4.11',
    date: '2026-11-09',
    title: 'Playback Studio no celular e no tablet',
    items: [
      'Agora dá pra instalar o Playback Studio na tela de início do celular e do tablet. Ele abre como app, em tela cheia.',
      'Com o celular deitado, você vê o mesmo layout do computador: transporte no topo, repertório, mixer completo e pads, sem nada cortado.',
      'O app se ajusta a qualquer tela: iPhone, iPad, notebook e computador. A página não rola mais inteira e nenhum botão some.',
      'Mixer sem canal cortado pela metade, com encaixe ao deslizar o dedo. No Separador, os controles e as ondas rolam juntos.',
    ],
  },
  {
    version: '1.4.10',
    date: '2026-11-09',
    title: 'Click do separador no tempo da música',
    items: [
      'O click agora nasce alinhado à bateria: o app mede o BPM exato e onde cai o primeiro tempo, e o click acompanha do começo ao fim da música sem escorregar.',
      'Todas as faixas do separador tocam juntas na mesma batida, inclusive depois de pular pra outro trecho ou repetir em loop.',
      'Novo botão "Detectar BPM da música" e opção "Mover o 1" pra acertar o tempo forte do compasso. O ajuste fino SYNC (±10 ms) voltou a funcionar.',
      'Corrigido o erro ao enviar música pelo iPad e iPhone ("Invalid contentType").',
    ],
  },
  {
    version: '1.4.7',
    date: '2026-07-09',
    title: 'Separador de faixas ajustado pro celular e tablet',
    items: [
      'Layout do separador reorganizado pra telas menores: mixer e ondas continuam lado a lado, sem sobrepor botões nem cortar o nome da música.',
      'A área de ondas agora rola de lado pra você ver a música inteira, sem ficar comprimida.',
      'Linha de transporte (BPM/TOM/play/voz/sync/volume) corrigida pra nunca mais cortar botões e agora fica centralizada em qualquer tamanho de tela.',
    ],
  },
  {
    version: '1.3.17',
    date: '2026-07-08',
    title: 'Ajustes de lançamento',
    items: [
      'Melhorias de segurança e estabilidade em toda a plataforma.',
      'Ajustes nos planos: no Livre, sua biblioteca de separações fica salva no próprio aparelho; a biblioteca em nuvem e o repertório fazem parte dos planos pagos.',
    ],
  },
  {
    version: '1.3.16',
    date: '2026-06-28',
    title: 'Separações novas ficam firmes',
    items: [
      'Ao reabrir uma separação, as faixas continuam carregando mesmo depois de gerar o click, adicionar a voz guia ou ajustar o mixer. Antes, nesses casos, elas podiam voltar a aparecer em branco.',
      'Separações antigas que já estavam com as faixas em branco ainda precisam ser refeitas uma vez pra voltar a funcionar.',
    ],
  },
  {
    version: '1.3.15',
    date: '2026-06-28',
    title: 'Suas separações voltam a abrir',
    items: [
      'Ao reabrir uma separação salva, as faixas agora carregam normalmente. Antes, depois de um tempo, elas podiam aparecer em branco.',
      'As separações feitas a partir de agora ficam guardadas de forma permanente, prontas pra abrir sempre que você quiser.',
      'Separações antigas que já estavam com as faixas em branco precisam ser refeitas uma vez pra voltar a funcionar.',
    ],
  },
  {
    version: '1.3.14',
    date: '2026-06-28',
    title: 'Espaço controla a página certa',
    items: [
      'Na tela de separação, apertar Espaço agora toca e pausa as faixas separadas, e não mais a playback que estava aberta por trás.',
      'Cada tela responde só ao próprio áudio: o que você faz controla a página em que você está.',
    ],
  },
  {
    version: '1.3.13',
    date: '2026-06-26',
    title: 'Planos mais claros',
    items: [
      'O plano Livre agora foca em experimentar a separação: você separa em 2 faixas (voz e instrumental) e ouve cada uma no mixer, até 5 músicas por mês.',
      'Baixar as faixas, separar em 4 ou 6, BPM detectado pela IA, voz guia e marcar seções pra repetir trechos ao vivo agora fazem parte dos planos Pro e Studio.',
      'Quem já é Pro ou Studio continua com tudo liberado, sem mudança.',
    ],
  },
  {
    version: '1.3.12',
    date: '2026-06-26',
    title: 'Editou na biblioteca, atualiza em todo lugar',
    items: [
      'Ao editar nome, tom, BPM ou capa de uma música na biblioteca, a alteração agora aparece também na música já baixada, no repertório e no Modo Ao Vivo. Antes ficava com os dados antigos de quando você baixou.',
      'A atualização vale tanto online quanto offline: a versão salva no aparelho também é corrigida.',
    ],
  },
  {
    version: '1.3.11',
    date: '2026-06-26',
    title: 'Separação de faixas repaginada',
    items: [
      'A tela de separação ganhou visual novo: controles numa barra no topo, faixas bem mais coloridas, cronômetro da música e botão de loop.',
      'Voz guia: agora você arrasta os marcadores na linha do tempo pra onde quiser, a auto detecção ficou mais precisa, e tem botão pra transformar em canal, igual ao click.',
      'O metrônomo manual e a voz guia voltaram a funcionar no app de computador.',
      'Salva tudo sozinho: marcadores, ajustes do mixer e os canais de click e voz guia. Tem botão Salvar e aviso de confirmação.',
      'Ao voltar da separação, você cai direto em Minhas Separações.',
    ],
  },
  {
    version: '1.3.7',
    date: '2026-06-15',
    title: 'Planos atualizados',
    items: [
      'O Modo Ao Vivo, onde a banda acompanha pelo celular, agora faz parte dos planos Pro e Studio.',
      'Loop infinito das partes da música nos planos pagos. No Livre você repete um trecho até 4 vezes.',
      'No Studio, a banda controla as repetições e as seções direto do celular, sem limite de aparelhos.',
    ],
  },
  {
    version: '1.3.6',
    date: '2026-06-15',
    title: 'Repita partes da música ao vivo',
    items: [
      'Marque as seções da música (Intro, Verso, Refrão...) e repita qualquer parte: escolha quantas vezes ou deixe em loop infinito.',
      'Use o botão Voltar pra retornar a uma parte no fim da seção atual, sem cortar nada.',
      'Barra de seções nova com a forma de onda da música e as partes em cores.',
      'Atalhos no teclado: espaço toca/pausa, setas andam na música, e as letras I, V, P, R, B, F marcam as partes.',
      'A banda também repete e volta as partes pelo celular, no Modo Ao Vivo.',
      'As marcações, letra e cifra agora ficam salvas no aparelho, pra usar offline.',
    ],
  },
  {
    version: '1.3.5',
    date: '2026-06-15',
    title: 'Importar faixas do computador corrigido',
    items: [
      'Resolvido o travamento ao importar faixas direto do computador pelo app.',
      'As faixas agora carregam e aparecem no repertório normalmente.',
    ],
  },
  {
    version: '1.3.4',
    date: '2026-06-15',
    title: 'Atualizar ficou mais fácil',
    items: [
      'Quando sai uma versão nova, aparece um botão Atualizar no topo do app.',
      'A aba de Novidades também mostra um aviso com botão pra baixar.',
      'O app passa a checar atualização toda vez que você volta pra ele.',
    ],
  },
  {
    version: '1.3.3',
    date: '2026-06-15',
    title: 'Upload de músicas no app corrigido',
    items: [
      'Agora dá pra subir capa e faixas direto pelo app de computador.',
      'Resolvido o travamento ao adicionar arquivos do seu computador.',
      'O envio de pads do sistema também voltou a funcionar no app.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-06-13',
    title: 'Atualizações também no navegador',
    items: [
      'Quem usa pelo navegador agora é avisado quando sai uma versão nova.',
      'Um clique em Atualizar e você já está na versão mais recente, sem cache antigo.',
      'Sua aba de Perfil e Novidades disponível em todas as plataformas.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-06-13',
    title: 'Atualizações automáticas',
    items: [
      'No Windows, o app baixa e instala as novidades sozinho. É só reiniciar quando avisar.',
      'No Mac, o app avisa quando sai uma versão nova, com um clique pra baixar.',
      'Agora você não precisa ficar de olho no site pra atualizar.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-06-13',
    title: 'Seu perfil e novidades',
    items: [
      'Nova aba de Perfil: troque seu nome, foto e senha.',
      'Esta aba de Novidades, pra você acompanhar cada atualização.',
      'Tutorial guiado do app e da Separação de Faixas.',
      'Correções no Modo Ao Vivo no Windows.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-06-12',
    title: 'Playback Studio para desktop',
    items: [
      'App para Mac e Windows, com tudo funcionando offline.',
      'Modo Ao Vivo: a banda conecta pelo celular e acompanha a sessão.',
      'Controle pela banda: transporte, repertório, mixer, pads e tom.',
      'Letra e cifra com busca automática e rolagem sincronizada.',
    ],
  },
];

export const CURRENT_VERSION = CHANGELOG[0].version;
