"""Genera publicacion/data/story.json con los agregados que usa el scrollytelling.

Fuente: datos/desaparecidos_colombia.csv (datos.gov.co 8hqm-7fdt, corte 30-sep-2026).
Corte "Alerta Rosa": 29-abr-2026 (comunicado Minjusticia).

Uso:
    .venv\\Scripts\\python.exe src\\exportar_story.py
"""

import datetime as dt
import json
from pathlib import Path

import polars as pl

RAIZ = Path(__file__).resolve().parent.parent
CSV = RAIZ / "datos" / "desaparecidos_colombia.csv"
SALIDA = RAIZ / "publicacion" / "data" / "story.json"

CORTE = dt.date(2026, 4, 29)
INICIO = dt.date(2024, 1, 1)
E = "entidad_que_realiza_el_registro_de_la_desaparicion"

CORTO = {
    "Fiscalía General de la Nación": "Fiscalía (FGN)",
    "Instituto Colombiano de Bienestar Familiar": "ICBF",
    "Instituto Nacional de Medicina Legal y Ciencias Forenses": "Medicina Legal",
    "Fiscalía - Cuerpo Técnico Investigación": "Fiscalía – CTI",
    "Policía Nacional": "Policía Nacional",
    "Fiscalía - UNDDHH y DIH": "Fiscalía – DDHH y DIH",
    "Centro de Identificación Humana": "Centro de Identificación Humana",
    "Personería": "Personería",
    "Comisión Búsqueda Personas Desaparecidas": "Comisión de Búsqueda",
    "Unidad de Búsqueda de Personas Desaparecidas": "Unidad de Búsqueda (UBPD)",
    "Fiscalía - Unidad Justicia y Paz": "Fiscalía – Justicia y Paz",
    "Fiscalía - Desaparición Forzada y Desplazamiento Forzado": "Fiscalía – Desap. Forzada",
    "Ministerio de Salud y Protección Social": "MinSalud",
}
SECTOR = {
    "Fiscalía (FGN)": "Judicial · SPOA",
    "Fiscalía – CTI": "Judicial · SPOA",
    "Fiscalía – DDHH y DIH": "Judicial · SPOA",
    "Fiscalía – Justicia y Paz": "Judicial · SPOA",
    "Fiscalía – Desap. Forzada": "Judicial · SPOA",
    "ICBF": "Protección · SIM",
    "Medicina Legal": "Forense · SIRDEC",
    "Centro de Identificación Humana": "Forense · SIRDEC",
    "Policía Nacional": "Policía",
    "Comisión de Búsqueda": "Búsqueda humanitaria",
    "Unidad de Búsqueda (UBPD)": "Búsqueda humanitaria",
    "Personería": "Ministerio Público",
    "MinSalud": "Salud",
}
FOCO = (
    (pl.col("sexo_del_desaparecido") == "Mujer")
    & pl.col("grupo_mayor_y_menor_de_edad_del_desaparecido").str.starts_with("a)")
    & pl.col(E).is_in(["Fiscalía General de la Nación", "Instituto Colombiano de Bienestar Familiar"])
    & (pl.col("estado_de_la_desaparicion") == "Desaparecido")
    & (pl.col("localidad_donde_ocurre_la_desaparicion") == "Sin Información")
    & pl.col("escolaridad_del_desaparecido").is_in(["Sin escolaridad", "Sin información"])
)
NO_INFO = ["Sin información", "Sin Información", "No Sabe / No Informa"]


def main() -> None:
    df = pl.read_csv(CSV, null_values=["N/A", "NA", ""], infer_schema_length=0)
    df = df.with_columns(
        pl.col("fecha_de_la_desaparicion").str.slice(0, 10).str.to_date(strict=False).alias("f"),
        pl.col(E).replace_strict(CORTO, default=pl.col(E)).alias("ent"),
        FOCO.alias("foco"),
    )
    n_total = df.height
    fecha_corrupta = df.filter(pl.col("f").is_null()).height
    ok = df.filter(pl.col("f").is_not_null())
    hora_cero = ok.filter(pl.col("fecha_de_la_desaparicion").str.contains("T00:00:00")).height
    ultimo = ok["f"].max()

    # --- Serie anual (contexto) ---
    anual = ok.group_by(pl.col("f").dt.year().alias("anio")).len().sort("anio")

    # --- Serie mensual 2024+ por grupo ---
    d = ok.filter(pl.col("f") >= INICIO).with_columns(
        pl.when(pl.col("f") >= CORTE).then(pl.lit("post")).otherwise(pl.lit("pre")).alias("p")
    )
    mensual = (
        d.group_by(pl.col("f").dt.truncate("1mo").alias("mes"))
        .agg(
            pl.len().alias("total"),
            (pl.col("ent") == "Fiscalía (FGN)").sum().alias("fgn"),
            (pl.col("ent") == "ICBF").sum().alias("icbf"),
            pl.col("foco").sum().alias("foco"),
            ((pl.col("sexo_del_desaparecido") == "Mujer")
             & pl.col("grupo_mayor_y_menor_de_edad_del_desaparecido").str.starts_with("a)")).sum().alias("ninas"),
        )
        .sort("mes")
        .with_columns((pl.col("total") - pl.col("fgn") - pl.col("icbf")).alias("resto"))
    )

    dias_pre = (CORTE - INICIO).days
    dias_post = (ultimo - CORTE).days + 1
    k_pre, k_post = 30.4375 / dias_pre, 30.4375 / dias_post

    # --- Tasa mensual por entidad antes / después ---
    por_ent = (
        d.group_by("ent", "p").len()
        .pivot(on="p", index="ent", values="len").fill_null(0)
        .with_columns((pl.col("pre") * k_pre).alias("mes_pre"), (pl.col("post") * k_post).alias("mes_post"))
        .sort("post", descending=True)
    )

    post = d.filter(pl.col("p") == "post")
    pre = d.filter(pl.col("p") == "pre")

    # --- Perfiles antes / después ---
    def perfil(col, valores):
        out = {}
        for nombre, sub in (("pre", pre), ("post", post)):
            out[nombre] = {v: round(sub.filter(pl.col(col) == v).height / sub.height * 100, 1) for v in valores}
        return out

    perfiles = {
        "mujer": perfil("sexo_del_desaparecido", ["Mujer"]),
        "menor": perfil("grupo_mayor_y_menor_de_edad_del_desaparecido", ["a) Menores de Edad (<18 años)"]),
        "sin_escolaridad": perfil("escolaridad_del_desaparecido", ["Sin escolaridad"]),
        "desaparecido": perfil("estado_de_la_desaparicion", ["Desaparecido"]),
    }

    # --- Heatmap de calidad (periodo post), % de valores no informativos ---
    cols_ent = ["Fiscalía (FGN)", "ICBF", "Medicina Legal", "Fiscalía – CTI", "Policía Nacional"]
    post_h = post.with_columns(
        pl.when(pl.col("ent").is_in(cols_ent)).then(pl.col("ent")).otherwise(pl.lit("Otras")).alias("col")
    )
    es_bog = pl.col("departamento_donde_ocurre_la_desaparicion_dane") == "Bogotá D.C."
    filas = [
        ("Hora del hecho", pl.col("fecha_de_la_desaparicion").str.contains("T00:00:00"), None,
         "Todas las fechas vienen a las 00:00: no hay hora real"),
        ("Localidad / comuna fuera de Bogotá", pl.col("localidad_donde_ocurre_la_desaparicion") == "Sin Información", ~es_bog,
         "El campo intraurbano solo existe para Bogotá"),
        ("Localidad en Bogotá", pl.col("localidad_donde_ocurre_la_desaparicion") == "Sin Información", es_bog,
         "Casos de Bogotá sin localidad"),
        ("UPZ / barrio / cuadrante", pl.lit(True), None, "El campo no existe en el registro"),
        ("Clasificación del hecho", pl.col("clasificacion_de_la_desaparicion").is_in(NO_INFO), None,
         "Sin saber si es forzada, trata, reclutamiento…"),
        ("Escolaridad: «Sin información»", pl.col("escolaridad_del_desaparecido").is_in(NO_INFO), None, ""),
        ("Escolaridad: «Sin escolaridad»", pl.col("escolaridad_del_desaparecido") == "Sin escolaridad", None,
         "Posible valor por defecto del formulario"),
        ("Identidad de género", pl.col("identidad_de_genero_del_desaparecido").is_in(NO_INFO), None, ""),
        ("Pertenencia grupal", pl.col("pertenencia_grupal").is_in(NO_INFO), None, ""),
        ("Zona urbana / rural", pl.col("zona_donde_ocurre_la_desaparicion").is_in(NO_INFO), None, ""),
        ("País de nacimiento", pl.col("pais_de_nacimiento_del_desaparecido").is_in(NO_INFO), None, ""),
    ]
    columnas = cols_ent + ["Otras"]
    heat = []
    for nombre, cond, filtro, nota in filas:
        base = post_h if filtro is None else post_h.filter(filtro)
        for c in columnas:
            sub = base.filter(pl.col("col") == c)
            n = sub.height
            v = sub.filter(cond).height if n else 0
            heat.append({"campo": nombre, "entidad": c, "n": n, "pct": round(v / n * 100, 1) if n else None, "nota": nota})

    # --- Anomalías puntuales ---
    desde20 = ok.filter(pl.col("f") >= dt.date(2020, 1, 1))
    dia1 = desde20.filter(pl.col("f").dt.day() == 1).height
    esperado_dia1 = desde20.height * 12 / 365.25
    bog = ok.filter(pl.col("departamento_donde_ocurre_la_desaparicion_dane") == "Bogotá D.C.")
    clave = ["f", "codigo_dane_municipio", "sexo_del_desaparecido",
             "grupo_de_edad_quinquenal_del_desaparecido", "escolaridad_del_desaparecido"]
    grupos = d.group_by(clave).agg(pl.len().alias("n"), pl.col("ent").n_unique().alias("ne"))
    dup = grupos.filter(pl.col("ne") > 1)

    # --- Sankey (periodo post): sector -> entidad -> estado ---
    flujo = post.group_by("ent", "estado_de_la_desaparicion").len()
    links = []
    for ent, n in post.group_by("ent").len().iter_rows():
        links.append({"source": SECTOR.get(ent, "Otro"), "target": ent, "value": n})
    for ent, est, n in flujo.iter_rows():
        links.append({"source": ent, "target": est, "value": n})
    estado_ent = (
        flujo.with_columns((pl.col("len") / pl.col("len").sum().over("ent") * 100).round(1).alias("pct"))
        .filter(pl.col("estado_de_la_desaparicion") == "Desaparecido")
        .join(post.group_by("ent").len().rename({"len": "n"}), on="ent")
        .sort("n", descending=True)
    )

    # --- Grupo foco ---
    foco_post = post.filter(pl.col("foco"))
    foco_edad = foco_post.group_by("grupo_de_edad_quinquenal_del_desaparecido").len().sort("grupo_de_edad_quinquenal_del_desaparecido")
    foco_depto = foco_post.group_by("departamento_donde_ocurre_la_desaparicion_dane").len().sort("len", descending=True).head(6)
    entidades_presentes = ok.filter(pl.col(E).is_in(list(CORTO))).select(pl.col("ent").n_unique()).item()

    tot_pre = pre.height * k_pre
    tot_post = post.height * k_post
    otras_pre = pre.filter(~pl.col("ent").is_in(["Fiscalía (FGN)", "ICBF"])).height * k_pre
    otras_post = post.filter(~pl.col("ent").is_in(["Fiscalía (FGN)", "ICBF"])).height * k_post

    # --- Verificación de cifras de prensa (niñas y adolescentes = mujeres < 18 años) ---
    nina = (pl.col("sexo_del_desaparecido") == "Mujer") & pl.col("grupo_mayor_y_menor_de_edad_del_desaparecido").str.starts_with("a)")
    menor = pl.col("grupo_mayor_y_menor_de_edad_del_desaparecido").str.starts_with("a)")
    bogota = pl.col("departamento_donde_ocurre_la_desaparicion_dane") == "Bogotá D.C."

    def contar(cond, anio, m1, m2):
        return ok.filter(cond & (pl.col("f").dt.year() == anio) & pl.col("f").dt.month().is_between(m1, m2)).height

    ninas_mes = (
        ok.filter(nina & pl.col("f").dt.year().is_in([2025, 2026]) & (pl.col("f").dt.month() <= ultimo.month))
        .group_by(pl.col("f").dt.year().alias("anio"), pl.col("f").dt.month().alias("mes")).len()
        .sort("anio", "mes")
    )
    ninas_ent = (
        ok.filter(nina & pl.col("f").dt.year().is_in([2025, 2026]) & (pl.col("f").dt.month() <= ultimo.month))
        .group_by("ent", pl.col("f").dt.year().alias("anio")).len()
        .pivot(on="anio", index="ent", values="len").fill_null(0)
        .sort("2026", descending=True)
    )
    verificacion = {
        "ninas_ene_sep": {"y2025": contar(nina, 2025, 1, 9), "y2026": contar(nina, 2026, 1, 9)},
        "ninas_ene_abr": {"y2025": contar(nina, 2025, 1, 4), "y2026": contar(nina, 2026, 1, 4)},
        "ninas_may_sep": {"y2025": contar(nina, 2025, 5, 9), "y2026": contar(nina, 2026, 5, 9)},
        "bogota_menores_ene_ago": {"y2025": contar(bogota & menor, 2025, 1, 8), "y2026": contar(bogota & menor, 2026, 1, 8)},
        "ninas_mes": [{"anio": a, "mes": m, "n": n} for a, m, n in ninas_mes.iter_rows()],
        "ninas_entidad": [{"ent": r["ent"], "y2025": r["2025"], "y2026": r["2026"]} for r in ninas_ent.iter_rows(named=True)],
    }

    # --- Personas detrás de las cifras: registros de 2026 por edad, sexo y estado ---
    a26 = ok.filter(pl.col("f").dt.year() == 2026)
    piramide = (
        a26.group_by("grupo_de_edad_quinquenal_del_desaparecido", "sexo_del_desaparecido", "estado_de_la_desaparicion").len()
        .sort("grupo_de_edad_quinquenal_del_desaparecido")
    )
    ciclo = (
        a26.group_by("ciclo_vital_del_desaparecido", "estado_de_la_desaparicion").len()
        .sort("ciclo_vital_del_desaparecido")
    )
    personas = {
        "total": a26.height,
        "desde": a26["f"].min().isoformat(),
        "hasta": a26["f"].max().isoformat(),
        "estado": {e: n for e, n in a26.group_by("estado_de_la_desaparicion").len().iter_rows()},
        "sexo": {s: n for s, n in a26.group_by("sexo_del_desaparecido").len().iter_rows()},
        "piramide": [{"edad": g, "sexo": s, "estado": e, "n": n} for g, s, e, n in piramide.iter_rows()],
        "ciclo": [{"ciclo": c, "estado": e, "n": n} for c, e, n in ciclo.iter_rows()],
    }

    story = {
        "personas": personas,
        "verificacion": verificacion,
        "meta": {
            "fuente": "Datos Abiertos Colombia · Desaparecidos en Colombia (8hqm-7fdt)",
            "registros": n_total,
            "ultimo_dato": ultimo.isoformat(),
            "corte_alerta_rosa": CORTE.isoformat(),
            "entidades_en_registro": entidades_presentes,
            "dias_pre": dias_pre,
            "dias_post": dias_post,
        },
        "kpi": {
            "mensual_pre": round(tot_pre, 1),
            "mensual_post": round(tot_post, 1),
            "variacion_pct": round((tot_post / tot_pre - 1) * 100, 1),
            "otras_pre": round(otras_pre, 1),
            "otras_post": round(otras_post, 1),
            "otras_var_pct": round((otras_post / otras_pre - 1) * 100, 1),
            "foco_pre_mes": round(pre.filter(pl.col("foco")).height * k_pre, 1),
            "foco_post_mes": round(foco_post.height * k_post, 1),
            "foco_post_n": foco_post.height,
            "post_n": post.height,
        },
        "anual": [{"anio": a, "n": n} for a, n in anual.iter_rows()],
        "mensual": [
            {**r, "mes": r["mes"].isoformat()} for r in mensual.iter_rows(named=True)
        ],
        "entidades": [
            {"ent": r["ent"], "pre": r["pre"], "post": r["post"],
             "mes_pre": round(r["mes_pre"], 1), "mes_post": round(r["mes_post"], 1)}
            for r in por_ent.iter_rows(named=True)
        ],
        "perfiles": perfiles,
        "heatmap": {"columnas": columnas, "filas": [f[0] for f in filas], "celdas": heat},
        "anomalias": {
            "fecha_corrupta": fecha_corrupta,
            "hora_cero": hora_cero,
            "hora_cero_pct": round(hora_cero / ok.height * 100, 2),
            "dia1_obs": dia1,
            "dia1_esperado": round(esperado_dia1),
            "bogota_total": bog.height,
            "bogota_sin_localidad": bog.filter(pl.col("localidad_donde_ocurre_la_desaparicion") == "Sin Información").height,
            "dup_grupos": dup.height,
            "dup_registros": int(dup["n"].sum()),
            "dane_nulo": df.filter(pl.col("codigo_dane_municipio").is_null()).height,
        },
        "sankey": links,
        "desaparecido_por_entidad": [
            {"ent": e, "pct": p, "n": n} for e, _, _, p, n in estado_ent.iter_rows()
        ],
        "foco": {
            "edad": [{"g": g, "n": n} for g, n in foco_edad.iter_rows()],
            "depto": [{"d": g, "n": n} for g, n in foco_depto.iter_rows()],
        },
    }
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(story, ensure_ascii=False, indent=1), encoding="utf-8")
    # Copia como script para que el sitio funcione también abierto con doble clic (file://)
    SALIDA.with_suffix(".js").write_text(
        "window.STORY = " + json.dumps(story, ensure_ascii=False) + ";\n", encoding="utf-8"
    )
    print(f"OK -> {SALIDA} (+ story.js)")
    print(json.dumps(story["kpi"], indent=1, ensure_ascii=False))
    print(json.dumps(story["anomalias"], indent=1, ensure_ascii=False))
    print(story["desaparecido_por_entidad"])


if __name__ == "__main__":
    main()
