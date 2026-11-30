"""
Gera o mapa de notas do jogo a partir da faixa de guitarra isolada.

Uso:
  python gerar-mapa.py <guitarra.m4a> <bpm> <saida.json>

Precisa de numpy e do ffmpeg no PATH.

Como funciona:
1. Detecta os ataques da guitarra (fluxo espectral) e acha a grade do BPM.
2. Corta a música em compassos e agrupa os compassos que soam iguais
   (mesmas notas, mesmo ritmo). Cada grupo ganha UM padrão de notas, copiado
   em todas as repetições: riff repetido = sequência repetida na tela.
3. O padrão do Difícil sai do compasso "mais típico" do grupo; Médio e Fácil
   são reduções dele (menos notas, menos colunas), como num jogo de verdade.
"""
import json
import subprocess
import sys

import numpy as np

SR = 22050
HOP = 220  # ~10 ms
NFFT = 2048
SEMELHANCA = 0.66  # quão parecidos dois compassos precisam ser para contar como repetição


def carregar(path):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def espectro(x):
    win = np.hanning(NFFT).astype(np.float32)
    n = 1 + (len(x) - NFFT) // HOP
    idx = np.arange(NFFT)[None, :] + HOP * np.arange(n)[:, None]
    return np.abs(np.fft.rfft(x[idx] * win, axis=1)).astype(np.float32)


def croma(S):
    """Energia por nota musical (12 classes) em cada quadro."""
    freqs = np.fft.rfftfreq(NFFT, 1 / SR)
    ok = (freqs > 75) & (freqs < 2500)
    classe = (np.round(12 * np.log2(freqs[ok] / 440)) % 12).astype(int)
    C = np.zeros((S.shape[0], 12), dtype=np.float32)
    for k in range(12):
        C[:, k] = S[:, ok][:, classe == k].sum(1)
    return C


def detectar_ataques(S):
    logS = np.log1p(100 * S)
    fluxo = np.maximum(0, np.diff(logS, axis=0)).sum(1)
    fluxo = np.concatenate([[0], fluxo])
    fluxo /= fluxo.max()
    rms = np.sqrt((S ** 2).mean(1))
    rms_db = 20 * np.log10(rms / rms.max() + 1e-9)

    w = 25
    pad = np.pad(fluxo, w, mode="edge")
    med = np.array([np.median(pad[i:i + 2 * w + 1]) for i in range(len(fluxo))])
    picos = []
    for i in range(1, len(fluxo) - 1):
        if fluxo[i] < med[i] + 0.04:
            continue
        if fluxo[i] < fluxo[i - 1] or fluxo[i] < fluxo[i + 1]:
            continue
        if rms_db[i] < -38:  # guitarra calada: ignora vazamento
            continue
        if picos and i - picos[-1] < 6:  # 60 ms
            if fluxo[i] > fluxo[picos[-1]]:
                picos[-1] = i
            continue
        picos.append(i)
    return np.array(picos), fluxo, rms_db


def achar_fase(tempos, forcas, bpm):
    passo = 60 / bpm / 4
    melhor = (0, -1)
    for fase in np.arange(0, passo, 0.002):
        d = (tempos - fase) / passo
        erro = np.abs(d - np.round(d)) * passo
        nota = (forcas * np.exp(-(erro / 0.02) ** 2)).sum()
        if nota > melhor[1]:
            melhor = (fase, nota)
    return melhor[0]


def achar_cabeca_compasso(tempos, forcas, fase, bpm):
    """Entre as 16 posições possíveis, escolhe onde começa o compasso
    (onde caem os ataques mais fortes)."""
    passo = 60 / bpm / 4
    slots = np.round((tempos - fase) / passo).astype(int)
    soma = np.zeros(16)
    for s, f in zip(slots, forcas):
        soma[s % 16] += f
    # o tempo 1 costuma ser forte e o 3 também; testa cada deslocamento
    pontos = [soma[k] * 2 + soma[(k + 8) % 16] + 0.5 * (soma[(k + 4) % 16] + soma[(k + 12) % 16]) for k in range(16)]
    return fase + int(np.argmax(pontos)) * passo


def altura(S, quadro):
    seg = S[quadro + 2:quadro + 10].mean(0)
    freqs = np.fft.rfftfreq(NFFT, 1 / SR)
    hps = seg.copy()
    for h in (2, 3):
        dec = seg[::h]
        hps[:len(dec)] *= dec
    faixa = (freqs > 70) & (freqs < 1300)
    f = freqs[faixa][np.argmax(hps[faixa])]
    return int(round(69 + 12 * np.log2(f / 440)))


def duracao(rms_db, quadro, limite_quadro):
    pico = rms_db[quadro:quadro + 5].max()
    j = quadro + 5
    while j < limite_quadro and rms_db[j] > pico - 8:
        j += 1
    return (j - quadro) * HOP / SR


def impressao_compasso(C, fluxo, ini, fim):
    """Assinatura do compasso: croma + ataques em 16 fatias."""
    q0, q1 = int(ini * SR / HOP), int(fim * SR / HOP)
    if q1 > len(C):
        return None, 0
    bordas = np.linspace(q0, q1, 17).astype(int)
    crom = np.array([C[bordas[i]:bordas[i + 1]].mean(0) for i in range(16)])
    atq = np.array([fluxo[bordas[i]:bordas[i + 1]].max() for i in range(16)])
    energia = crom.sum()
    crom = np.log1p(crom / (crom.max() + 1e-9) * 50)
    vet = np.concatenate([crom.ravel() / (np.linalg.norm(crom) + 1e-9),
                          0.8 * atq / (np.linalg.norm(atq) + 1e-9)])
    return vet / np.linalg.norm(vet), energia


def colunas_por_altura(alturas, n_col, centro):
    """Notas iguais na mesma coluna, mais aguda mais à direita.
    `centro` (0 a 1) empurra o desenho para a direita em trechos agudos."""
    unicas = sorted(set(alturas))
    u = len(unicas)
    if u <= n_col:
        livre = n_col - u
        desloc = int(round(centro * livre))
        mapa = {p: i + desloc for i, p in enumerate(unicas)}
    else:
        lo, hi = unicas[0], unicas[-1]
        mapa = {p: int(round((p - lo) / (hi - lo) * (n_col - 1))) for p in unicas}
    return [mapa[a] for a in alturas]


def analisar(path, bpm):
    """Grade do BPM + compassos agrupados por repetição. Usado também pelo montar-mapa.py."""
    x = carregar(path)
    S = espectro(x)
    C = croma(S)
    picos, fluxo, rms_db = detectar_ataques(S)
    tempos = picos * HOP / SR
    forcas = fluxo[picos]
    fase = achar_fase(tempos, forcas, bpm)
    batida = 60 / bpm
    passo16 = batida / 4
    compasso = batida * 4
    cabeca = achar_cabeca_compasso(tempos, forcas, fase, bpm)
    while cabeca - compasso > -passo16:
        cabeca -= compasso
    dur_total = len(x) / SR
    n_comp = int(np.ceil((dur_total - cabeca) / compasso))
    print(f"{len(picos)} ataques, grade em {fase * 1000:.0f} ms, {n_comp} compassos")

    # ---- agrupa compassos repetidos ----
    impressoes, energias = [], []
    for k in range(n_comp):
        v, e = impressao_compasso(C, fluxo, cabeca + k * compasso, cabeca + (k + 1) * compasso)
        impressoes.append(v)
        energias.append(e)
    e_ref = np.percentile([e for e in energias if e], 90)
    validos = [k for k in range(n_comp) if impressoes[k] is not None and energias[k] >= e_ref * 0.02]
    # tira o que é comum à música toda, para comparar só o que diferencia os compassos
    media = np.mean([impressoes[k] for k in validos], axis=0)
    for k in validos:
        z = impressoes[k] - media
        impressoes[k] = z / (np.linalg.norm(z) + 1e-9)
    grupo = [-1] * n_comp
    centros = []  # soma das impressões de cada grupo
    for k in validos:
        sims = [float(impressoes[k] @ (c / np.linalg.norm(c))) for c in centros]
        if sims and max(sims) >= SEMELHANCA:
            gk = int(np.argmax(sims))
            centros[gk] = centros[gk] + impressoes[k]
        else:
            gk = len(centros)
            centros.append(impressoes[k].copy())
        grupo[k] = gk

    membros = {}
    for k, gk in enumerate(grupo):
        if gk >= 0:
            membros.setdefault(gk, []).append(k)
    repetidos = sum(len(m) for m in membros.values() if len(m) > 1)
    print(f"{len(membros)} padrões diferentes; {repetidos} compassos são repetições de algum padrão")

    # compasso mais típico de cada grupo (o mais parecido com os outros)
    modelo = {}
    for gk, ks in membros.items():
        if len(ks) == 1:
            modelo[gk] = ks[0]
        else:
            M = np.array([impressoes[k] for k in ks])
            modelo[gk] = ks[int(np.argmax((M @ M.T).sum(1)))]

    return dict(x=x, S=S, C=C, picos=picos, fluxo=fluxo, rms_db=rms_db, tempos=tempos, forcas=forcas,
                fase=fase, batida=batida, passo16=passo16, compasso=compasso, cabeca=cabeca,
                dur_total=dur_total, n_comp=n_comp, grupo=grupo, modelo=modelo)


def gerar(path, bpm, saida):
    a = analisar(path, bpm)
    S, picos, rms_db, tempos, forcas = a["S"], a["picos"], a["rms_db"], a["tempos"], a["forcas"]
    fase, batida, passo16, compasso, cabeca = a["fase"], a["batida"], a["passo16"], a["compasso"], a["cabeca"]
    dur_total, n_comp, grupo, modelo = a["dur_total"], a["n_comp"], a["grupo"], a["modelo"]

    # ---- notas do compasso-modelo, no Difícil ----
    alt_global = []
    ataques_do_compasso = {}
    for gk, k in modelo.items():
        ini = cabeca + k * compasso
        sel = (tempos >= ini - passo16 / 2) & (tempos < ini + compasso - passo16 / 2)
        lista = []
        usados = set()
        for t, f, q in sorted(zip(tempos[sel], forcas[sel], picos[sel]), key=lambda z: -z[1]):
            slot = int(round((t - ini) / passo16))
            if slot in usados or slot < 0 or slot > 15:
                continue
            usados.add(slot)
            rel_grade = slot * passo16
            rel = rel_grade if abs((t - ini) - rel_grade) < 0.035 else t - ini
            lista.append({"slot": slot, "rel": rel, "forca": float(f), "quadro": int(q), "altura": altura(S, q)})
        lista.sort(key=lambda n: n["rel"])
        ataques_do_compasso[gk] = lista
        alt_global += [n["altura"] for n in lista]
    a_lo, a_hi = np.percentile(alt_global, 10), np.percentile(alt_global, 90)
    corte_forca = {"dificil": 0, "medio": np.percentile([n["forca"] for l in ataques_do_compasso.values() for n in l], 30)}

    niveis = {
        # nome: (colunas usadas, quais posições de 16 avos valem)
        "dificil": (5, lambda s: True),
        "medio": (4, lambda s: s % 2 == 0),  # colcheias
        "facil": (3, lambda s: s % 4 == 0),  # só nas batidas
    }

    padroes = {nome: {} for nome in niveis}
    for gk, lista in ataques_do_compasso.items():
        for nome, (n_col, vale) in niveis.items():
            if nome == "facil":
                # uma nota por batida: a mais forte que cair naquela batida
                por_batida = {}
                for n in lista:
                    b = int(round(n["slot"] / 4))
                    if b > 3:
                        continue
                    if b not in por_batida or n["forca"] > por_batida[b]["forca"]:
                        por_batida[b] = n
                escolhidas = [n for _, n in sorted(por_batida.items())]
            else:
                escolhidas = [n for n in lista if vale(n["slot"]) and n["forca"] >= corte_forca.get(nome, 0)]
            if not escolhidas:
                padroes[nome][gk] = []
                continue
            alts = [n["altura"] for n in escolhidas]
            centro = float(np.clip((np.mean(alts) - a_lo) / max(a_hi - a_lo, 1), 0, 1))
            cols = colunas_por_altura(alts, n_col, centro)
            padroes[nome][gk] = [(n["rel"], c, n["quadro"]) for n, c in zip(escolhidas, cols)]

    # ---- espalha os padrões por todos os compassos do grupo ----
    mapa = {"bpm": bpm, "offset": round(float(fase), 4), "duracao": round(dur_total, 3), "niveis": {}}
    for nome, (n_col, _) in niveis.items():
        notas = []
        for k in range(n_comp):
            gk = grupo[k]
            if gk < 0:
                continue
            ini = cabeca + k * compasso
            for rel, c, quadro in padroes[nome][gk]:
                t = ini + rel
                if 0 < t < dur_total - 0.5:
                    notas.append([t, c, quadro])
        notas.sort()
        # notas longas: medidas no compasso-modelo, cortadas antes da próxima nota
        final = []
        for i, (t, c, quadro) in enumerate(notas):
            prox = notas[i + 1][0] if i + 1 < len(notas) else t + 4
            dur = duracao(rms_db, quadro, quadro + int((prox - t - 0.05) * SR / HOP))
            sub = passo16 if nome == "dificil" else passo16 * 2 if nome == "medio" else batida
            longa = dur >= max(2 * sub, batida * 0.75) and prox - t > batida
            comp = round(float(np.floor(dur / sub) * sub), 3) if longa else 0
            final.append([round(float(t), 3), int(c), comp])
        mapa["niveis"][nome] = {"colunas": n_col, "notas": final}
        longas = sum(1 for n in final if n[2])
        print(f"{nome}: {len(final)} notas ({longas} longas), {len(final) / (dur_total / 60):.0f}/min")

    with open(saida, "w", encoding="utf-8") as fp:
        json.dump(mapa, fp, separators=(",", ":"))
    return grupo


if __name__ == "__main__":
    g = gerar(sys.argv[1], float(sys.argv[2]), sys.argv[3])
    print("grupos por compasso:", " ".join(str(x) if x >= 0 else "." for x in g))
