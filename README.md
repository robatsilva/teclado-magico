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
