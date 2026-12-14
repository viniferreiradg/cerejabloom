"""
Transforma a gravação feita em /game/gravar no mapa do jogo.

Uso:
  python montar-mapa.py <pasta-da-musica> <guitarra.m4a> <saida.json>
  ex.: python montar-mapa.py seed-assets/jogo/mar-de-marmara public/jogo/mar-de-marmara/guitarra.m4a public/jogo/mar-de-marmara/mapa.json

O que a gravação define (gosto humano): QUANDO tem nota, em QUAL tecla
(A S D F G = colunas 1 a 5), acordes e notas longas (tecla segurada).
O que o script define: a correção do atraso do teclado/som, o encaixe na
grade de 16 avos e as versões Médio e Fácil.

Se existir gravacao-medio.json (ou gravacao-facil.json) na pasta, aquele nível vem dele,
como foi editado à mão no /game/gravar, em vez de ser simplificado a partir do Difícil.
"""
import importlib.util
import json
import os
import sys

import numpy as np

_spec = importlib.util.spec_from_file_location("gerar_mapa", os.path.join(os.path.dirname(__file__), "gerar-mapa.py"))
gm = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gm)

JUNTOS = 0.07  # toques mais próximos que isso viram um acorde
LONGA = 0.3  # segurou mais que isso = nota longa


def agrupar_toques(toques, juntos=JUNTOS):
    """Toques simultâneos -> uma nota com N teclas."""
    notas = []
    for tq in sorted(toques, key=lambda x: x["t"]):
        if notas and tq["t"] - notas[-1]["t"] <= juntos:
            n = notas[-1]
            n["teclas"].add(tq["tecla"])
            n["dur"] = max(n["dur"], tq["dur"])
        else:
            notas.append({"t": tq["t"], "dur": tq["dur"], "teclas": {tq["tecla"]}})
    return notas


def nivel_editado(pasta, nome, n_col):
    """Nível editado à mão (gravacao-<nome>.json, já nos tempos do mapa), ou None."""
    caminho = os.path.join(pasta, f"gravacao-{nome}.json")
    if not os.path.exists(caminho):
        return None
    with open(caminho, encoding="utf-8") as fp:
        toques = json.load(fp)["toques"]
    return montar_nivel(toques, n_col)


def montar_nivel(toques, n_col):
    """Toques já nos tempos do mapa -> notas do nível: só as colunas que ele tem, acorde de
    até 2 notas (as das pontas) e nota longa que não passa por cima da próxima na coluna."""
    saida = []
    for n in agrupar_toques(toques, 0.005):
        cols = sorted({min(k, n_col - 1) for k in n["teclas"]})
        if len(cols) > 2:
            cols = [cols[0], cols[-1]]
        dur = n["dur"] if n["dur"] >= LONGA else 0
        saida += [[round(n["t"], 3), c, round(dur, 3)] for c in cols]
    ultima = {}
    for x in saida:
        ant = ultima.get(x[1])
        if ant and ant[2] and ant[0] + ant[2] > x[0] - 0.08:
            ant[2] = round(max(0, x[0] - 0.08 - ant[0]), 3)
            if ant[2] < LONGA:
                ant[2] = 0
        ultima[x[1]] = x
    return saida


def corrigir_atraso(notas, tempos):
    """Mediana da distância até o ataque mais próximo = atraso do teclado + som."""
    difs = []
    for n in notas:
        i = np.searchsorted(tempos, n["t"])
        cand = [tempos[j] - n["t"] for j in (i - 1, i) if 0 <= j < len(tempos)]
        d = min(cand, key=abs) if cand else 1
        if abs(d) < 0.2:
            difs.append(d)
    return float(np.median(difs)) if difs else 0.0


def montar(pasta, guitarra, saida):
    with open(os.path.join(pasta, "gravacao.json"), encoding="utf-8") as fp:
        grav = json.load(fp)
    bpm = float(grav.get("bpm", 90))
    a = gm.analisar(guitarra, bpm)
    tempos = a["tempos"]
    fase, batida, passo16 = a["fase"], a["batida"], a["passo16"]

    # gravação corrigida: acorde é só o que está exatamente no mesmo tempo
    notas = agrupar_toques(grav["toques"], 0.005 if grav.get("corrigida") else JUNTOS)
    # gravação já corrigida (vinda do próprio mapa, para editar no /game/gravar): sem atraso de novo
    atraso = 0.0 if grav.get("corrigida") else corrigir_atraso(notas, tempos)
    print(f"{len(grav['toques'])} toques -> {len(notas)} notas; atraso corrigido: {atraso * 1000:+.0f} ms")

    # ---- encaixe ----
    na_grade = 0
    corrigida = bool(grav.get("corrigida"))
    for n in notas:
        if corrigida:
            # tempos já encaixados (e talvez ajustados à mão no gravador): ficam como estão.
            # Em música rápida a menor longa do encaixe (2 dezesseis avos) é menor que LONGA
            n["dur"] = n["dur"] if n["dur"] >= min(LONGA, passo16 * 2) - 0.001 else 0
            continue
        # toda nota vai para o 16 avo mais próximo: as guitarras tocam em 16 avos, e nota
        # fora da grade aparece colada nas linhas de batida, parecendo erro
        t = n["t"] + atraso
        t, na_grade = fase + round((t - fase) / passo16) * passo16, na_grade + 1
        n["t"] = round(float(t), 3)
        if n["dur"] >= LONGA:
            fim = n["t"] + n["dur"]
            fim = fase + round((fim - fase) / passo16) * passo16
            n["dur"] = round(max(fim - n["t"], passo16 * 2), 3)
        else:
            n["dur"] = 0
    # dois toques que caíram no mesmo ponto viram um
    unicas = []
    for n in notas:
        if unicas and abs(n["t"] - unicas[-1]["t"]) < 0.02:
            u = unicas[-1]
            u["teclas"] |= n["teclas"]
            u["dur"] = max(u["dur"], n["dur"])
        else:
            unicas.append(n)
    notas = unicas
    # nota longa não pode passar por cima da próxima
    for i in range(len(notas) - 1):
        if notas[i]["dur"] and notas[i]["t"] + notas[i]["dur"] > notas[i + 1]["t"] - 0.08:
            notas[i]["dur"] = round(max(0, notas[i + 1]["t"] - 0.08 - notas[i]["t"]), 3)
            if notas[i]["dur"] < passo16 * 2:
                notas[i]["dur"] = 0
    print(f"encaixe: {na_grade} notas na grade de 16 avos")

    # ---- níveis ----
    # Difícil é a gravação. Médio e Fácil são o Difícil com menos notas: cada nota
    # que fica continua no mesmo tempo e na mesma coluna; só as colunas que o nível
    # não tem são puxadas para a última que ele tem (no Médio, G vira F; no Fácil,
    # F e G viram D).
    def linhas(n, cols):
        return [[n["t"], c, n["dur"]] for c in cols]

    def simplificar(n_col, intervalo, max_acorde, dur_minima):
        saida, ultimo, segura_ate = [], -9.0, {}
        for n in notas:
            if n["t"] - ultimo < intervalo - 0.02:
                continue  # rápido demais para o nível: fica só a primeira do trecho
            cols = sorted({min(k, n_col - 1) for k in n["teclas"]})
            if len(cols) > max_acorde:
                cols = [cols[0], cols[-1]] if max_acorde == 2 else [cols[0]]
            ultimo = n["t"]
            dur = n["dur"] if n["dur"] >= dur_minima else 0
            for c in cols:
                # coluna ainda segurando uma nota longa: a longa acaba antes desta
                fim = segura_ate.get(c)
                if fim is not None and fim > n["t"] - 0.08:
                    for x in reversed(saida):
                        if x[1] == c and x[2]:
                            x[2] = round(max(0, n["t"] - 0.08 - x[0]), 3)
                            if x[2] < passo16 * 2:
                                x[2] = 0
                            break
                segura_ate[c] = n["t"] + dur
            saida += linhas(dict(n, dur=dur), cols)
        return saida

    # offset: onde começa um compasso (as linhas de batida do jogo partem dele, e a mais forte é a
    # cabeça do compasso); a "fase" sozinha só acerta a grade de 16 avos, não a batida
    resultado = {"bpm": bpm, "offset": round(float(a["cabeca"] % a["compasso"]), 4), "duracao": round(a["dur_total"], 3), "niveis": {}}

    # Difícil: a gravação, só que acorde de 3 notas vira de 2 (as das pontas): no celular,
    # três dedos juntos não dá
    dificil = []
    for n in notas:
        cols = sorted(n["teclas"])
        dificil += linhas(n, [cols[0], cols[-1]] if len(cols) > 2 else cols)
    # Médio: 4 colunas, notas a pelo menos 3/4 de batida uma da outra, acordes de até 2 notas
    medio = nivel_editado(pasta, "medio", 4) or simplificar(4, batida * 0.75, 2, 0)
    # Fácil: 3 colunas, notas a pelo menos 1,5 batida uma da outra, uma nota por vez,
    # só longas de uma batida ou mais
    facil = nivel_editado(pasta, "facil", 3) or simplificar(3, batida * 1.5, 1, batida)

    for nome, lista, n_col in (("facil", facil, 3), ("medio", medio, 4), ("dificil", dificil, 5)):
        resultado["niveis"][nome] = {"colunas": n_col, "notas": lista}
        acordes = len(lista) - len({x[0] for x in lista})
        print(f"{nome}: {len(lista)} notas, {sum(1 for x in lista if x[2])} longas, "
              f"{acordes} notas extras de acorde, {len({x[0] for x in lista}) / (a['dur_total'] / 60):.0f} toques/min")

    # A grade de um mapa que já existe fica como está: o offset foi acertado de ouvido (o
    # detector de ataques marca uns 80 ms antes do som, e o áudio de Mar de Mármara foi
    # adiantado para casar com a grade), e as mudanças de compasso (ex.: o 6/8 do fim de Mar de
    # Mármara) são escritas à mão. Remontar só troca as notas e a duração.
    if os.path.exists(saida):
        with open(saida, encoding="utf-8") as fp:
            antigo = json.load(fp)
        niveis = resultado.pop("niveis")
        resultado["offset"] = antigo.get("offset", resultado["offset"])
        if antigo.get("compassos"):
            resultado["compassos"] = antigo["compassos"]
        resultado["niveis"] = niveis
    with open(saida, "w", encoding="utf-8") as fp:
        json.dump(resultado, fp, separators=(",", ":"))


if __name__ == "__main__":
    montar(sys.argv[1], sys.argv[2], sys.argv[3])
