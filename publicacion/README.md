# Alerta Rosa · scrollytelling (D3)

Sitio estático: `index.html`, `css/`, `js/`, `data/story.json`. No requiere build.

## Actualizar los datos

```powershell
.venv\Scripts\python.exe src\extraer_datos.py      # descarga el CSV (opcional)
.venv\Scripts\python.exe src\exportar_story.py     # regenera publicacion\data\story.json
```

## Ver en local

```powershell
.venv\Scripts\python.exe -m http.server 8000 --directory publicacion
# abrir http://localhost:8000
```

## Publicar en Vercel

Opción A, desde el panel: sube el proyecto a GitHub, crea un proyecto en vercel.com,
selecciona el repositorio, **Root Directory = `publicacion`**, Framework = *Other*,
sin comando de build.

Opción B, con la CLI (requiere Node.js):

```powershell
npm i -g vercel
cd publicacion
vercel          # preview
vercel --prod   # producción
```
