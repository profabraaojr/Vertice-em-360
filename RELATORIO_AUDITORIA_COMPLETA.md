# Relatório de auditoria completa: VÉRTICE

Data: 27/12/2026 · Base auditada: commit `4bd44c5` (versão publicada, cache `v51`) · Ramo: `claude/auditoria-completa` (cache `v52`, **ainda não publicado**)

## 1. Diagnóstico geral

Não encontrei falha que impeça o jogo de funcionar em uma instalação normal. Encontrei **um defeito crítico condicionado** (dados salvos inválidos impediam a abertura), **três de severidade alta** (perda de progresso, jogador dentro da parede, missão 4 aparentemente sem saída) e problemas menores de missão e interface. Os defeitos listados na seção 4 foram corrigidos e retestados.

O que este relatório **não** cobre: desempenho em aparelho real, percepção de áudio, jogabilidade avaliada por pessoas, multiplayer entre redes diferentes e o ranking em produção. A seção 7 traz o procedimento para cada um.

## 2. Método e limites dos testes

- Análise estática (ESLint 9), `npm audit`, conferência dos arquivos de `vendor/` e leitura do código.
- Testes automatizados em navegador sem placa de vídeo (Chromium com SwiftShader), avançando a simulação quadro a quadro. Os scripts estão em `tests/` e usam o Playwright da máquina, sem nova dependência no jogo.
- Nas missões, o roteiro de teste deixa o agente invulnerável e o transporta até os objetivos. Isso comprova a lógica (objetivos, gatilhos, vitória, derrota e gravação), **não** a dificuldade nem o percurso feito por uma pessoa.
- Multiplayer com dois navegadores e um servidor PeerJS local.

Para repetir:

```bash
node tests/armas.cjs
node tests/partidas.cjs
node tests/missoes.cjs
node tests/sistemas.cjs
node tests/resto.cjs
node tests/janela.cjs
node tests/telas.cjs
```

## 3. Inventário dos sistemas

| Sistema | Arquivos principais | Situação |
|---|---|---|
| Laço, estados e menus | `main.js`, `menu.js` | Testado |
| Regras de partida | `game.js` | Testado |
| Jogador, colisão, escalada | `player.js`, `physics.js` | Testado, 1 correção |
| Armas, balística, explosivos | `config.js`, `weapon.js`, `balistica.js`, `ordnance.js` | Testado |
| NPCs e navegação | `bot.js`, `nav.js` | Testado |
| Campanha (4 missões) | `story.js`, `roteiro.js`, `cinema.js` | Testado, 3 correções |
| Treinamento | `training.js` | Teste de fumaça (entrar e disparar ou golpear) |
| Interface e toque | `hud.js`, `css/style.css`, `touch*.js`, `controleditor.js` | Testado, 2 correções |
| Dados salvos | `settings.js`, `profiles.js` | Testado, 1 correção |
| Multiplayer | `net.js`, `coop.js`, `lobby.js` | Testado em rede local |
| Áudio | `audio.js` | Só execução sem erro |
| Ranking e retransmissão | `ranking.js`, `supabase/` | Leitura de código |

Tecnologias: JavaScript em módulos, Three.js 0.187.0, PeerJS 1.5.5, esbuild 0.28.2. Não havia testes no repositório.

## 4. Problemas encontrados e corrigidos

| # | Severidade | Problema | Causa | Correção | Evidência |
|---|---|---|---|---|---|
| 1 | CRÍTICO (com salvamento inválido) | Valores fora de faixa no armazenamento impediam o jogo de abrir; outros quebravam a partida ou o modo história | `settings.js` aceitava qualquer tipo | Cada campo é conferido por tipo, faixa e lista; o inválido volta ao padrão | 8 salvamentos corrompidos abrem e jogam |
| 2 | ALTO | Sair durante a cena final apagava a missão cumprida | Progresso gravado só ao montar a tela de resultado | Gravação no instante da vitória | Antes: não gravava. Depois: grava |
| 3 | ALTO | Escalar o peitoril de uma janela jogava o jogador para dentro da parede | No quadro seguinte, o corpo ainda media 1,8 m, colidia com a verga e era empurrado para o lado | O corpo termina a escalada já agachado | `tests/janela.cjs` falha sem a correção e passa com ela |
| 4 | ALTO | Missão 4 podia parecer sem saída para quem não deixasse o posto | 5 dos 7 inimigos não eram visíveis do alto (posições iniciais) e os aliados param sob ameaça | Após 30 s parados, a equipe marca quem bloqueia; o texto da missão avisa que é preciso descer | Antes: 420 s sem terminar. Depois: marcador "Bloqueio" e conclusão |
| 5 | MÉDIO | Missão 1 encerrava assim que o último suspeito se rendia, sem tempo para algemá-lo ou recolher o material | Vitória imediata | Janela de 20 s com aviso e marcador; o bônus de tempo para na rendição | 7 de 7 algemados e material recolhido |
| 6 | MÉDIO | No celular, modo história: indicador de vento esticado sobre os botões, objetivos sobre o FOGO esquerdo | Duas regras de CSS somadas | Regras separadas para toque | Capturas antes e depois |
| 7 | BAIXO | Textos de 9 e 9,5 px | CSS | 10 px | Varredura de telas |
| 8 | BAIXO | Mata-mata sem adversário quebrava a tela de jogo (só alcançável com dado editado) | `hud.js` supunha um segundo colocado | Proteção no HUD e mínimo de 1 bot | Teste de colisão sem bots |

Arquivos do jogo alterados: `js/settings.js`, `js/story.js`, `js/player.js`, `js/hud.js`, `css/style.css`, `sw.js`, `dist/vertice.html`. Acrescentados: `tests/` e este relatório.

## 5. Resultados dos testes (após as correções)

**Armas (24 de fogo e 4 lâminas).** Cadência medida bate com a configurada (diferença de até 3%); recarga igual à especificada; munição se conserva; dano do primeiro disparo igual à ficha, limitado a 100 de vida; lâminas não ferem fora do alcance. Granada acoplada: um disparo consome uma carga.

**Partidas.** Morte, renascimento em 3 s, vida e munição refeitas, proteção de renascimento, fim por pontos, por rodadas e por tempo; sem renascimento durante a rodada em equipe.

**NPCs.** 4 mapas, 2 modos, 11 bots, 240 s de jogo em cada combinação: nenhum parado por mais de 1,5 s fora de combate, nenhum dentro de parede ou fora do mapa. Custo da simulação entre 1,2 e 1,7 ms por quadro nesta máquina, sem contar o desenho.

**Missões.** As quatro concluídas, com progresso salvo. Derrotas confirmadas: morte do agente, refém ou civil atingido, alarme e bomba esgotados, fuga de Vugo e equipe abatida.

**Casos extremos.** Sem munição, troca durante a recarga, morte durante a recarga, dano repetido após a morte, pausa, 6 reinícios seguidos, reinício com o painel da bomba aberto e saída para o menu: sem travamento nem duplicação.

**Telas.** 19 telas em 5 resoluções (1920×1080, 1366×768 e três tamanhos de celular): sem erros de execução, texto cortado ou elemento fora da tela pelo detector automático, complementado por revisão visual das capturas.

**Colisão.** 8 direções a partir de 6 pontos em cada mapa, correndo e pulando: nenhum quadro dentro de objeto, fora do mapa ou abaixo do chão. Os pontos de partida são sorteados, então a varredura reduz o risco sem eliminá-lo.

**Memória e desenho.** Ao alternar mapas 16 vezes, geometrias, texturas e memória ficam estáveis. Por quadro: 202 a 309 chamadas de desenho e 36 a 160 mil triângulos, com Ferrugem como o mapa mais pesado. Primeira carga: 96 arquivos, 8,1 MB sem compressão.

**Multiplayer (rede local).** Criar sala, entrar por link, iniciar, movimento do convidado (6,4 m, mesma posição nas duas telas), mensagens malformadas ignoradas pelo anfitrião, saída do anfitrião com aviso ao convidado.

**Estática e segurança.** 0 erros e 8 avisos de variável sem uso; 0 vulnerabilidades no `npm audit`; CSP restringe scripts à própria origem; o anfitrião valida posição, cadência e armas dos convidados.

## 6. Pendências (não corrigidas)

| Severidade | Item | Observação |
|---|---|---|
| Decisão de projeto | Nove rifles e a escopeta eliminam com um tiro no tronco em distâncias curtas | Nas arenas pequenas, os rifles antimaterial se equivalem; a diferença aparece no alcance e na penetração. Flecha e Guará são as pistolas mais lentas (0,68 s) |
| MÉDIO | Travamentos relatados em celular | Sem aparelho para medir. A redução gráfica foi revertida a seu pedido e não a reapliquei |
| MÉDIO | Pontuação do ranking é informada pelo aparelho | O servidor limita valor, ritmo e total diário, mas não comprova a partida |
| BAIXO | Celular estreito: placar do topo apertado; fala de rádio encosta no botão TROCAR; título da missão cruza os objetivos por alguns segundos | Os botões continuam acionáveis |
| BAIXO | Celular em pé: a tabela de controles fica estreita e mostra teclas de computador | |
| BAIXO | 8 variáveis sem uso | Não mexi, para não alterar código sem ganho |

## 7. O que falta validar fora deste ambiente

1. **Multiplayer entre redes.** Confirmar no Supabase os segredos `CF_TURN_KEY_ID` e `CF_TURN_API_TOKEN`; depois, criar a sala no Wi-Fi e entrar por um celular usando dados móveis.
2. **FPS no celular.** Em Configurações, ligar o contador de FPS, jogar 2 minutos em Ferrugem com 11 bots e anotar o valor, o modelo do aparelho e a qualidade escolhida.
3. **Áudio.** Com fones: tiros, recarga, passos, explosão, rádio e os três volumes (geral, efeitos, música).
4. **Ranking.** Terminar uma partida com perfil criado e conferir a entrada na lista. O ambiente de auditoria não alcança o Supabase.
5. **Missões jogadas por pessoa.** Uma vez cada, em Soldado, sem ajuda: registrar onde ficou sem saber o que fazer.

## 8. Recomendações

1. Publicar as correções depois de aprová-las e jogar a missão 4 e uma escalada de janela no endereço público.
2. Rodar `tests/` antes de cada publicação.
3. Decidir o balanceamento dos rifles de precisão a partir de partidas reais, não destes números de alvo parado.

## Restauração

O estado anterior é o commit `4bd44c5`, que continua sendo o `main` publicado. Voltar a ele desfaz toda a auditoria.

Observação: a publicação envia o repositório inteiro, portanto este relatório e a pasta `tests/` ficarão acessíveis no site se forem para o `main`.
