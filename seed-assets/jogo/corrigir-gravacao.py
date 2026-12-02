"""
Troca a gravação de uma música pelos tempos já corrigidos do mapa (Difícil), para o
/game/gravar mostrar e editar as notas no tempo certo. A gravação original fica
guardada como gravacao-bruta.json.

Uso: python corrigir-gravacao.py <pasta-da-musica> <mapa.json>
  ex.: python corrigir-gravacao.py seed-assets/jogo/souvenir public/jogo/souvenir/mapa.json
"""
import json
import os
import shutil
import sys

pasta, mapa = sys.argv[1], sys.argv[2]
arq = os.path.join(pasta, "gravacao.json")
with open(arq, encoding="utf-8") as fp:
    grav = json.load(fp)
if grav.get("corrigida"):
    sys.exit("a gravação já está corrigida")
shutil.copy(arq, os.path.join(pasta, "gravacao-bruta.json"))
with open(mapa, encoding="utf-8") as fp:
    notas = json.load(fp)["niveis"]["dificil"]["notas"]
grav["toques"] = [{"t": t, "dur": d, "tecla": c} for t, c, d in sorted(notas)]
grav["corrigida"] = True
with open(arq, "w", encoding="utf-8") as fp:
    json.dump(grav, fp, ensure_ascii=False, indent=1)
print(f"{len(grav['toques'])} toques no tempo corrigido em {arq}")
