"""
Transforma uma imagem "estilo pixel art" gerada por IA (fundo verde liso) num sprite
de pixel art de verdade: recorta o fundo, reduz para uma grade de pixels real,
limita a paleta e garante o contorno escuro.

Uso: python pixelar-sprite.py <entrada> <saida.png> <altura-em-pixels> [cores]
  ex.: python pixelar-sprite.py tecladista.webp public/jogo/abertura/tecladista.png 110 28
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

entrada, saida, altura = sys.argv[1], sys.argv[2], int(sys.argv[3])
cores = int(sys.argv[4]) if len(sys.argv) > 4 else 28

a = np.asarray(Image.open(entrada).convert("RGB")).astype(np.int32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
# fundo = verde forte (com folga para a borda serrilhada)
fundo = (g - np.maximum(r, b) > 70) & (g > 140)
fundo = nd.binary_opening(fundo, iterations=1)
# os desenhos não têm verde: todo verde forte é fundo (inclusive o preso dentro do desenho)
sprite = ~fundo
# tira o reflexo verde que sobra nas bordas e nas partes claras (verde vira cinza)
g2 = np.minimum(g, np.maximum(r, b) + 12)
a = np.dstack([r, g2, b])
# tira o "halo" verde da borda do desenho
sprite = nd.binary_erosion(sprite, iterations=2)
ys, xs = np.nonzero(sprite)
y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
a, sprite = a[y0:y1, x0:x1], sprite[y0:y1, x0:x1]

H, W = sprite.shape
largura = max(1, round(W * altura / H))
# cor média de cada bloco só com os pixels do desenho; alfa pela fração de desenho no bloco
rgba = np.dstack([a * sprite[..., None], sprite.astype(np.int32) * 255]).astype(np.float64)
im = Image.fromarray(np.uint8(np.clip(rgba, 0, 255)), "RGBA")
peq = np.asarray(im.resize((largura, altura), Image.BOX)).astype(np.float64)
alfa = peq[..., 3] / 255
cor = np.where(alfa[..., None] > 0, peq[..., :3] / np.maximum(alfa[..., None], 1e-6), 0)
opaco = alfa > 0.5

# paleta limitada (estilo Mega Drive)
rgb = Image.fromarray(np.uint8(np.clip(cor, 0, 255)), "RGB")
q = rgb.quantize(colors=cores, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
cor = np.asarray(q).astype(np.uint8)

# contorno: todo pixel do desenho que encosta no fundo fica escuro
borda = opaco & ~nd.binary_erosion(opaco)
escuro = cor.astype(np.int32).sum(-1) < 150
cor = cor.copy()
cor[borda & ~escuro] = (18, 12, 20)

out = np.dstack([cor, np.where(opaco, 255, 0).astype(np.uint8)])
Image.fromarray(out, "RGBA").save(saida)
Image.fromarray(out, "RGBA").resize((largura * 4, altura * 4), Image.NEAREST).save(saida.replace(".png", "@4x-previa.png"))
print(f"{saida}: {largura}x{altura}, {len(np.unique(cor[opaco].reshape(-1, 3), axis=0))} cores")
