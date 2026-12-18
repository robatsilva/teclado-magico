# Medição do leitor de mãos (17/12/2026)

Não é treino: o modelo do Google (MediaPipe) fica como está. Aqui se mede onde ele falha e se escolhe
a configuração do app com números.

1. `python baixa.py` baixa uma amostra do 11k Hands (fotos reais de mãos em fundo branco, 190 pessoas;
   cópia `ryushinn/11k-Hands` no Hugging Face). As fotos não ficam no repositório.
2. `python cenas.py <parte> <de>` monta as cenas: duas mãos deitadas numa mesa, vistas por 5 posições de
   câmera, com 6 mesas, tronco, braços e objetos cor de pele, luz variada e 2/3 das mãos escurecidas
   para cobrir tons escuros. Como a posição é conhecida, sabe-se onde cada dedo deveria estar.
3. `node mede.cjs` roda cada estratégia no Chrome; `python resumo.py` mostra a tabela.

## Resultado (420 cenas, 840 mãos): mãos achadas

| Estratégia | Frontal baixa | Frontal média | Frontal alta | Traseira peito | Traseira alta | Todas |
|---|---|---|---|---|---|---|
| Imagem inteira, 0,5 (original) | 9% | 27% | 64% | 73% | 75% | 49% |
| Metades, 0,5 | 23% | 64% | 92% | 90% | 95% | 73% |
| **Metades, 0,3 (no app)** | 35% | 74% | 93% | 93% | 96% | 78% |
| Metades, 0,15 | 42% | 77% | 95% | 95% | 97% | 81% (19 mãos falsas) |

- Tom de pele, metades 0,3: clara 79%, média 81%, escura 69% (com 0,5: 74 / 77 / 59).
- Quando acha, o erro da ponta do dedo é 4 a 5% do tamanho da mão.
- Não ajudou: girar a imagem, recortes menores (zoom), clarear ou aumentar contraste. Em preto e branco cai para 3%: o leitor depende da cor.

## Limites
A mão é uma foto plana projetada na mesa, sem a espessura dos dedos: ângulos baixos saem piores que na
vida real. Pessoa e objetos são formas simples. Vale para comparar estratégias, não como taxa real.
