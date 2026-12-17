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
- Nada sai do aparelho: a CSP do `index.html` (`connect-src 'self'`) bloqueia até a estatística da biblioteca do Google.

## Origem
Base: github.com/zeshanabdullah10/Tabletone, commit a6ed243 (MIT, ver LICENSE), revisado antes de usar.
MediaPipe 1.0.1 do npm oficial. Mudanças: português, Dó-Ré-Mi, modo fácil de 5 teclas, mão sobre as teclas,
sem service worker, servidor local.

## Estado
- Testes: `npm test` (54). Ensaio no Chrome com foto de mãos e batidas simuladas: 39 de 40 tocaram, todas na tecla esperada.
- Falta: teste em celular com mão de verdade (Ajustes > Teste de acerto, depois Salvar dados do teste).
- Ainda não tem: teclas pretas, músicas para seguir.
