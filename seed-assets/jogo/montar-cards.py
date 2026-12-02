"""Monta as imagens de compartilhar do Cereja Hero (fundo de flores, marca e banda).

Uso, na raiz do projeto:
  python seed-assets/jogo/montar-cards.py
Saídas: public/jogo/og-2.png (prévia do /game, pronta) e as bases sem texto
public/jogo/card-previa.png (o /game/card escreve por cima) e card-story.png (compartilhar.ts).
A fonte pixel vem do cache do Next (.next), então o site precisa ter rodado antes.
"""
import glob
import io
import re
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

A = "public/jogo/"
N = Image.NEAREST
CREME, MOSTARDA, ESCURO = "#f9f8ed", "#e0a23c", "#1b1430"
# posição na marca (% da largura e da altura dela), como no menu (BANDA_NA_MARCA)
BANDA = [("baixista", -16.05, -40.96), ("baterista", 17.1, -40.3), ("tecladista", 49.7, -45.5), ("vocalista", 70.8, -46.7)]


def ler_fonte():
    for css in glob.glob(".next/**/page.css", recursive=True):
        for bloco in re.findall(r"@font-face \{[^}]*Press Start[^}]*\}", open(css, encoding="utf-8").read()):
            url = re.search(r"media/([\w.-]+-s\.p\.woff2)", bloco)
            if url:
                t = TTFont(glob.glob(f".next/**/{url[1]}", recursive=True)[0])
                t.flavor = None
                b = io.BytesIO()
                t.save(b)
                return b.getvalue()
    raise SystemExit("fonte pixel não encontrada: abra o /game no localhost antes")


def fundo(w, h, k):
    p = Image.open(A + "abertura/padrao.png").convert("RGB").resize((64 * k, 64 * k), N)
    im = Image.new("RGB", (w, h))
    for x in range((w // 2) % (64 * k) - 64 * k, w, 64 * k):
        for y in range(0, h, 64 * k):
            im.paste(p, (x, y))
    return im


def marca(im, cx, topo, k, hd):
    """Banda atrás da marca; a largura da marca vem do tamanho dos personagens (267 px por k)."""
    lw = (534 if hd else 267) * k
    lh = round(lw * 743 / 1296)
    x0 = round(cx - lw / 2 + lw * 0.055)  # a banda passa mais para a esquerda que para a direita
    for nome, x, y in BANDA:
        a = Image.open(f"{A}abertura/{nome}{'-hd' if hd else ''}.png").convert("RGBA")
        a = a.resize((a.width * k, a.height * k), N)
        im.paste(a, (round(x0 + lw * x / 100), round(topo + lh * y / 100)), a)
    logo = Image.open(A + "titulo/logo-hero.png").convert("RGBA").resize((lw, lh), Image.LANCZOS)
    im.paste(logo, (x0, topo), logo)
    return topo + lh


ttf = ler_fonte()


def texto(im, s, x, y, n, cor):
    g = ImageDraw.Draw(im)
    g.fontmode = "1"
    f = ImageFont.truetype(io.BytesIO(ttf), n)
    g.text((x + n // 8, y + n // 8), s, font=f, fill=ESCURO, anchor="mt")
    g.text((x, y), s, font=f, fill=cor, anchor="mt")


def salvar(im, nome):
    im.save(A + nome, optimize=True)


im = fundo(1200, 630, 2)
y = marca(im, 600, 178, 1, True)
texto(im, "O JOGO DE RITMO", 600, y + 26, 32, MOSTARDA)
texto(im, "DA CEREJA BLOOM", 600, y + 74, 32, CREME)
salvar(im, "og-2.png")

im = fundo(1200, 630, 2)
conjunto = Image.new("RGBA", (800, 480))
marca(conjunto, 400, 150, 1, True)
conjunto = conjunto.crop(conjunto.getbbox())
h = round(conjunto.height * 470 / conjunto.width)
conjunto = conjunto.resize((470, h), Image.LANCZOS)
im.paste(conjunto, (600 - 235, 28), conjunto)  # termina em y = 358
salvar(im, "card-previa.png")

im = fundo(1080, 1920, 4)
marca(im, 540, 470, 3, False)  # termina em y = 929
salvar(im, "card-story.png")
