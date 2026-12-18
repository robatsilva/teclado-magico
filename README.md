# Teclado Mágico (POC, 17/12/2026)

Piano em qualquer mesa, sem folha impressa: a câmera frontal vê os dedos, as teclas aparecem na tela
embaixo da mão, e o microfone ouve a batida.

## No ar
https://robatsilva.github.io/teclado-magico/ (GitHub Pages, ramo `main`; publicar = `git push`)

## Abrir
`abrir.cmd` (ou `node servidor.mjs`; `--so-pc` desliga o acesso pelo Wi-Fi).
- Neste PC, com webcam: http://localhost:8010
- Celular no mesmo Wi-Fi: https://IP-do-PC:8443. O navegador avisa do certificado caseiro: Avançado > Continuar.

## Como funciona
- Câmera diz **qual** tecla (MediaPipe, 21 pontos por mão); microfone diz **quando**.
- As duas mãos abertas marcam o lugar e o tamanho do teclado; 10 batidas acertam o atraso do aparelho.
- `src/render.js` recorta a mão do vídeo e cola por cima das teclas.
- Câmera à escolha: frontal (celular na frente, espelho) ou traseira (no corpo ou suporte, vê as próprias mãos).
- Na traseira, `src/estabiliza.js` prende o teclado à mesa quando o celular balança; precisa de alguma textura ou objeto na mesa.
- `src/hands.js` lê cada mão numa metade da imagem: de frente e de longe, a mão é pequena demais para o detector na imagem inteira (visto no primeiro teste real, 17/12).
- Nada sai do aparelho: a CSP do `index.html` (`connect-src 'self'`) bloqueia até a estatística da biblioteca do Google.

## Origem
Base: github.com/zeshanabdullah10/Tabletone, commit a6ed243 (MIT, ver LICENSE), revisado antes de usar.
MediaPipe 1.0.1 do npm oficial. Mudanças: português, Dó-Ré-Mi, modo fácil de 5 teclas, mão sobre as teclas,
sem service worker, servidor local.

## Estado
- Testes: `npm test` (66). Ensaio simulado no Chrome (40 batidas): frontal 40, traseira com balanço 35, todas na tecla esperada.
- Medição do leitor de mãos em 420 cenas (tons de pele, ângulos, fundo com pessoa e objetos): `tools/medicao/README.md`.
- Publicar: `node tools/carimba.mjs` (carimba a versão) e `git push`.
- Falta: teste em celular com mão de verdade (Ajustes > Teste de acerto, depois Salvar dados do teste).
- Ainda não tem: teclas pretas, músicas para seguir.

## Modo simples (padrão desde 18/12/2026)

O teclado fica desenhado por cima da imagem da câmera, num lugar fixo da tela. Não usa leitor de
mãos: a tecla sai de **o que se mexeu** dentro do teclado, olhando a ponta do movimento. Serve
uma mão só, luva, lápis ou brinquedo.

- **Quando tocou:** o som da batida na mesa, ou só a imagem (algo desce e para). Por isso funciona
  no ar, sem mesa.
- **Celular na mão:** o tremor da câmera é medido fora do teclado e descontado.
- **Mão na frente das teclas:** com o celular parado, o app aprende o fundo vazio e desenha por
  cima das teclas tudo que entrar. Com o celular na mão, as teclas ficam transparentes.
- **Deitado:** 8 teclas (ou 15, nos ajustes). **Em pé:** 5 teclas.
- O modo antigo (leitor de mãos) continua nos ajustes.

Ensaio no computador (mãos de foto, 40 batidas por rodada): frontal 40/40 com som e 40/40 só
imagem; traseira 40/40 com som e 38/40 só imagem; traseira balançando 40/40 com som e 38/40 só
imagem. Ainda falta o teste em celular de verdade.

## Teclado preso na mesa (`ar.html`, desde 18/12/2026)

Realidade aumentada do Chrome no Android (WebXR): o teclado tem tamanho de piano de verdade e fica
fixo no ponto da mesa escolhido, mesmo andando com o celular. Passo 1: posicionar, fixar e tocar
na tecla pela tela. Passo 2: toque com o dedo na mesa. A imagem da câmera (WebXR «camera-access»)
é desentortada para o plano do teclado, como vista de cima, e ali vale a leitura de movimento do
modo simples (dedo que desce e para, ou som da batida). Conferidos no computador só o desenho e
a vista de cima (`ar.html?demo`); a realidade aumentada só roda em celular.

## Câmera parada (`mesa.html`, desde 18/12/2026)

Para webcam de computador ou celular apoiado: 4 cantos arrastáveis prendem o teclado (formato de
piano) à imagem. Usa a mesma leitura do teclado preso na mesa (imagem desentortada para o plano
do teclado, dedo que desce e para, som da batida, mão recortada na frente das teclas) e o mesmo
arquivo de gravação de teste. Ensaio no computador com mãos de foto: toda batida vira nota; a
tecla certa em 24 de 40, com os erros na tecla vizinha (as teclas do ensaio são bem maiores que
os dedos, então serve só para conferir que tudo liga). Falta teste com webcam de verdade.

## Leitor de mãos na vista de cima (desde 18/12/2026)

Em `ar.html` e `mesa.html` o toque agora usa, nesta ordem: (1) leitor de mãos do Google sobre a
imagem do teclado vista de cima, que dá a ponta de cada dedo com nome e não depende da cor da mesa;
(2) sem mão à vista, pontas pelo recorte da mão contra a mesa vazia; (3) sem mesa aprendida,
movimento. Toca o dedo que levanta, desce e para (`pontas.js`); o som da batida diz quando.
Medido em gravação real do celular (mesa cor de pele, mão inteira à vista): tocado Dó2 Ré2 Mi2 Fá2,
lido Dó2 Ré2 Mi2 Fá2 e mais um Fá2 no fim. Com só as pontas dos dedos na imagem o leitor não acha a mão.
