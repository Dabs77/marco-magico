# ✨ Marco mágico

Forma una figura con tus dos manos frente a la cámara y mira lo que queda dentro con un filtro: térmica, rayos X, cómic, neón, caleidoscopio… Fuera de la figura te sigues viendo normal.

**Pruébalo:** https://dabs77.github.io/marco-magico/

## Cómo se usa

| Gesto | Qué hace |
| --- | --- |
| ✋🤚 Haz una **L** con el pulgar y el índice de cada mano | Entre las manos aparece la figura con el filtro |
| ↔️ Separa, junta o gira las manos | La figura cambia de tamaño, forma y ángulo |
| 🤏🤏 Pellizca con **las dos manos** a la vez | Siguiente filtro |
| ✊✊ **Dos puños** | Siguiente figura |
| 📸 Botón **Foto** o `Espacio` | Cuenta 3 segundos y guarda la imagen |

**Teclas:** `← →` filtro · `↑ ↓` figura · `Espacio` foto · `H` ocultar ayuda. Sin cámara, arrastra con el ratón para formar la figura.

## Figuras
- **🖼️ Marco libre:** los 4 dedos (dos pulgares y dos índices) son las esquinas, así que se deforma como muevas las manos.
- **⭕ Círculo, 🔺 Triángulo, 🔷 Rombo, ⬢ Hexágono, ⭐ Estrella y ❤️ Corazón:** se forman entre las dos manos y siguen su distancia y su inclinación.

## Filtros
🔥 Térmica · 🎞️ Cine negro · 👾 Píxeles · 💥 Cómic (posterizado, puntos y contornos) · 🩻 Rayos X · 🌈 Neón (bordes de colores) · 📺 Glitch · 🔮 Caleidoscopio · 🔍 Lupa · 🌙 Visión nocturna · 🍭 Psicodélico · 📜 Vintage

## Cómo funciona
- **[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker):** detecta las dos manos. Las puntas del pulgar y del índice se suavizan con un filtro One Euro para que la figura no tiemble.
- **La figura:** se dibuja como una máscara de borde suave en un canvas a media resolución.
- **El filtro:** un shader de **WebGL** dibuja la cámara y, solo donde la máscara lo indica, mezcla la versión filtrada. Todo corre en la tarjeta gráfica, a 60 fps.
- **Los efectos:** los filtros de bordes (cómic, rayos X y neón) usan el operador de Sobel. El caleidoscopio y la lupa usan el centro y el tamaño de la figura.

Todo corre en tu navegador; el video no sale de tu equipo.

## Correr localmente

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## Pruebas

`test/e2e_inject.js` reemplaza la cámara por dos manos sintéticas haciendo la L. Desde fuera se cambia la pose (`window.__pose = "frame" | "pinch" | "fist" | "none"`). Con eso se verifica que:

- La figura aparece y desaparece.
- Cada filtro cambia el color dentro de la figura y no fuera.
- El doble pellizco cambia el filtro y los dos puños cambian la figura.
- La foto se guarda.
