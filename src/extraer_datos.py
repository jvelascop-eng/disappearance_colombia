"""Descarga el dataset "Desaparecidos en Colombia" (datos.gov.co, 8hqm-7fdt) a CSV.

Usa la API SODA (Socrata) con paginación y autenticación por API Key
(ID_CLAVE_API / CLAVE_SECRETA_API en el archivo .env).

Uso:
    .venv\\Scripts\\python.exe src\\extraer_datos.py
    .venv\\Scripts\\python.exe src\\extraer_datos.py --where "a_o_de_la_desaparicion >= '2020'"
"""

import argparse
import csv
import io
import os
import time
from pathlib import Path

import requests
from dotenv import load_dotenv

RAIZ = Path(__file__).resolve().parent.parent  # carpeta del proyecto
URL = "https://www.datos.gov.co/resource/8hqm-7fdt.csv"
TAMANO_PAGINA = 50_000


def obtener_pagina(sesion, params, intentos=5):
    for intento in range(1, intentos + 1):
        try:
            r = sesion.get(URL, params=params, timeout=120)
            r.raise_for_status()
            r.encoding = "utf-8"
            return r.text
        except requests.RequestException as e:
            if intento == intentos:
                raise
            print(f"  Error ({e}); reintentando en {10 * intento}s...")
            time.sleep(10 * intento)


def descargar(salida: Path, where: str | None = None) -> int:
    load_dotenv(RAIZ / ".env")
    sesion = requests.Session()
    id_clave, secreto = os.getenv("ID_CLAVE_API"), os.getenv("CLAVE_SECRETA_API")
    if id_clave and secreto:
        sesion.auth = (id_clave, secreto)
    else:
        print("Aviso: sin credenciales en .env; se consulta de forma anónima (más lenta).")

    salida.parent.mkdir(parents=True, exist_ok=True)
    offset, total = 0, 0
    with open(salida, "w", encoding="utf-8-sig", newline="") as f:
        while True:
            params = {"$limit": TAMANO_PAGINA, "$offset": offset, "$order": ":id"}
            if where:
                params["$where"] = where
            texto = obtener_pagina(sesion, params)
            encabezado, _, filas = texto.partition("\n")
            if offset == 0:
                f.write(encabezado + "\n")
            if not filas.strip():
                break
            f.write(filas if filas.endswith("\n") else filas + "\n")
            # cuenta registros de esta página (las filas pueden tener saltos de línea entre comillas)
            n = sum(1 for _ in csv.reader(io.StringIO(filas)))
            total += n
            print(f"  {total:,} registros descargados")
            if n < TAMANO_PAGINA:
                break
            offset += TAMANO_PAGINA
    return total


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--salida", default=str(RAIZ / "datos" / "desaparecidos_colombia.csv"))
    p.add_argument("--where", help="Filtro SoQL opcional, p. ej. \"sexo_del_desaparecido = 'Mujer'\"")
    args = p.parse_args()
    print(f"Descargando {URL} ...")
    n = descargar(Path(args.salida), args.where)
    print(f"Listo: {n:,} registros en {args.salida}")
