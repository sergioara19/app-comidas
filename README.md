# MesaViva · Planificador Familiar de Comidas (PWA)

Aplicación web progresiva (**PWA Mobile-First**) en español para organizar la alimentación semanal de la familia, instalable en **Android** e **iOS** y 100% funcional **sin conexión** (offline) gracias a su Service Worker y almacenamiento local (`LocalStorage`).

## Funcionalidades incluidas
- **Menú semanal (Lunes a Domingo · Comida y Cena):** edición rápida de platos e ingredientes con cantidad aproximada y marca de **Congelado (`❄️`)**, botón **Plato cocinado** para descontar del inventario e **importador de menús** (Texto estructurado, CSV o JSON).
- **Alertas de descongelación:** detecta automáticamente los ingredientes congelados del menú de mañana, muestra un aviso destacado en `Menú` con lista interactiva de verificación y lanza notificaciones del navegador/PWA a la hora configurable (por defecto `20:00`).
- **Control de stock (`Nevera`, `Congelador`, `Despensa`):** buscador, filtros por estado (`Disponible`, `Poco`, `Agotado`), cambio rápido de estado y botones táctiles `+` / `-`.
- **Lista de la compra inteligente + Listonic:** configura tus días de supermercado (ej. lunes y jueves), calcula automáticamente lo que falta para cubrir hasta la siguiente compra cruzando el menú con tu inventario y permite **copiar o compartir directamente a Listonic** (`navigator.share` + portapapeles limpio, un producto por línea).
- **Recetas y variaciones:**
  - *Variar un plato:* elige un plato de tu menú o un grupo de ingredientes y recibe cambios de ingredientes y platos completamente distintos con esa misma base.
  - *Con lo que hay:* sugiere recetas ordenadas según tus ingredientes marcados como `Disponible`.
- **Ajustes y copia de seguridad:** exportar e importar todos los datos en un archivo **JSON**.

## Cómo abrirla ahora mismo en tu PC o móvil (Wi-Fi local)
1. Haz doble clic en **`iniciar_app.bat`** (usa el servidor integrado de Python).
2. Se abrirá en tu navegador en `http://localhost:8080`.
3. Para probarla desde tu móvil conectado a la misma Wi-Fi, abre la dirección `http://<IP-de-tu-PC>:8080` que aparece en la consola.

## Cómo instalarla como app en Android e iOS (HTTPS gratis)
Para que Android e iOS activen la instalación completa de PWA y el Service Worker desde cualquier lugar, sube esta carpeta (tal cual, sin compilar nada) a cualquier hosting estático gratuito con HTTPS:
- **Netlify Drop:** arrastra la carpeta completa a [app.netlify.com/drop](https://app.netlify.com/drop).
- **GitHub Pages** o **Cloudflare Pages**.

Luego ábrela en el móvil:
- **Android (Chrome):** Menú `⋮` → **Instalar aplicación**.
- **iPhone / iPad (Safari):** Botón **Compartir** → **Añadir a pantalla de inicio**.

## Estructura modular del proyecto
```text
├── index.html                  # Shell PWA mobile-first
├── manifest.webmanifest        # Manifiesto instalable Android/iOS
├── sw.js                       # Service Worker offline-first
├── iniciar_app.bat             # Lanzador local con Python
├── icons/                      # Iconos PNG (192, 512, maskable, Apple) y SVG
└── src/
    ├── main.js                 # Arranque, navegación inferior y badges
    ├── data/seedData.js        # Menú semanal, stock inicial y catálogo de recetas
    ├── state/store.js          # Estado reactivo + LocalStorage + backup JSON
    ├── domain/
    │   ├── constants.js        # Días, turnos, ubicaciones y utilidades de fecha
    │   ├── normalizer.js       # Coincidencia de ingredientes y conversión de unidades
    │   ├── defrostEngine.js    # Alertas y notificaciones de descongelación
    │   ├── shoppingEngine.js   # Motor predictivo por ciclos + exportador Listonic
    │   ├── importParser.js     # Importador Texto / CSV / JSON
    │   └── recipeEngine.js     # Motor de variaciones y "Cocinar con lo que hay"
    ├── services/
    │   ├── syncAdapter.js      # Punto de extensión para futura nube (Supabase/Firebase)
    │   └── aiRecipeService.js  # Punto de extensión para futura API de IA (Gemini/OpenAI)
    ├── styles/                 # Tokens, base responsive y componentes táctiles
    └── ui/                     # Helpers y vistas (Menú, Nevera, Compra, Recetas, Ajustes)
```
