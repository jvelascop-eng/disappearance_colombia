# ¿Por qué aumentaron los desaparecidos en Colombia?

Historia de datos (scrollytelling en D3) que verifica con datos públicos las cifras de prensa sobre el aumento de personas desaparecidas en Colombia en 2026.

**Hallazgo principal:** el salto en los registros no coincide con más hechos, sino con la entrada de la **Alerta Rosa** (29 de abril de 2026). Entre enero y abril de 2026 los registros de niñas y adolescentes subieron un 13 % frente a 2025; entre mayo y septiembre, un 298 %. Casi todo el aumento entra por dos entidades (ICBF y Fiscalía), mientras otras registraron menos. La historia también documenta problemas de calidad y de coordinación en el registro.

## Estructura

```
publicacion/          Sitio estático que se publica (Vercel, Root Directory = publicacion)
  index.html          Texto y estructura de la historia
  css/styles.css      Estilos
  js/main.js          Gráficos D3 y scrollytelling
  js/vendor/          D3 v7 y d3-sankey (locales, sin CDN)
  data/story.json     Cifras agregadas que usa la página (story.js es la misma data embebida)
  og-image.png        Imagen para compartir en redes
src/
  extraer_datos.py    Descarga el dataset completo desde datos.gov.co (API SODA)
  exportar_story.py   Calcula todas las cifras de la página y genera data/story.json y story.js
exploracion/          Notebook de exploración inicial
```

## Reproducir las cifras

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env                              # opcional: claves de la API
.venv\Scripts\python src\extraer_datos.py           # descarga datos/desaparecidos_colombia.csv (~108 MB)
.venv\Scripts\python src\exportar_story.py          # regenera publicacion/data/
.venv\Scripts\python -m http.server 8000 --directory publicacion
```

Luego abre http://localhost:8000. La página también funciona abriendo `publicacion/index.html` con doble clic.

## Fuentes

- Datos: [Desaparecidos en Colombia, histórico](https://www.datos.gov.co/Justicia-y-Derecho/Desaparecidos-en-Colombia-Hist-rico-septiembre-de-/8hqm-7fdt/about_data), datos.gov.co (`8hqm-7fdt`).
- Alerta Rosa: [Ministerio de Justicia y del Derecho](https://www.minjusticia.gov.co/programas-co/justicia-transicional/Paginas/Alerta-Rosa.aspx).
- Notas de prensa citadas: Agencia de Periodismo Investigativo, Crónica del Quindío (EFE) e Infobae (noviembre de 2026). Los enlaces están en la sección de fuentes de la página.

Solo se publican datos agregados; ningún registro individual se muestra ni se puede reconstruir.

## Uso de inteligencia artificial

La visualización se desarrolló con apoyo de inteligencia artificial. Las preguntas de investigación, el análisis, la verificación de las cifras y las conclusiones partieron del control, la decisión y la supervisión humana.

## Autor

Juan Sebastián Velasco · [LinkedIn](https://www.linkedin.com/in/juan-sebastian-velasco-p) · jvelascoing@gmail.com
