# Aquaventura · Cada gota cuenta

Juego web educativo sobre el desperdicio de agua doméstico. El jugador es un
inspector que recorre el barrio Los Cámbulos, detecta fugas, elige cómo gastar
el agua en tareas cotidianas y comprueba el resultado en el medidor.

El proyecto responde al **ODS 6 (Agua limpia y saneamiento)**, en particular a la
meta **6.4**: aumentar la eficiencia del uso del agua y reducir las pérdidas.
La mecánica central es simple y verificable: *lo que no se mide, no se puede
ahorrar*.

| Nivel | Escena | Mecánica principal |
| --- | --- | --- |
| 1 · La casa Ortiz | `Level1Scene` | Cerrar llaves, usar el detector, reparar fugas con el kit y validar el medidor |
| 2 · El patio | `Level2Scene` | Elegir método de uso del agua (manguera / cubeta / reutilizar) y encontrar una fuga enterrada |
| 3 · El día del corte | `Level3Scene` | Almacenar agua, cumplir las tareas del hogar y pasar la noche sin suministro |
| 4 · La cuadra | `Level4Scene` | Misión final contra reloj: salvar el caudal del río antes del mediodía |

---

## Índice

1. [Descripción general y stack tecnológico](#1-descripción-general-y-stack-tecnológico)
2. [Arquitectura desacoplada: UI + motor de juego](#2-arquitectura-desacoplada-ui--motor-de-juego)
3. [Estructura de carpetas](#3-estructura-de-carpetas)
4. [Programación orientada a objetos en el proyecto](#4-programación-orientada-a-objetos-en-el-proyecto)
5. [Estructuras de datos y métodos de iteración](#5-estructuras-de-datos-y-métodos-de-iteración)
6. [Estructuras de control](#6-estructuras-de-control)
7. [Instalación y ejecución local](#7-instalación-y-ejecución-local)
8. [Documentación de referencia](#8-documentación-de-referencia)

---

## 1. Descripción general y stack tecnológico

### 1.1 Propósito

Aquaventura es un proyecto académico con dos objetivos explícitos:

- **Educativo**: que el jugador entienda de dónde se pierde el agua en una
  vivienda y cuánto representa en litros, pesos y caudal de río.
- **Técnico**: demostrar una arquitectura donde una interfaz declarativa (React)
  y un motor de juego imperativo (Phaser 3) conviven sin acoplarse.

Cada nivel cierra con un resumen de desempeño (estrellas, litros, piezas
perdidas, decisiones) para que el aprendizaje quede cuantificado y no solo
narrado.

### 1.2 Stack

| Tecnología | Versión | Rol en el proyecto |
| --- | --- | --- |
| React | `^19.3.1` | Pantallas, HUD, modales y navegación entre estados |
| Vite | `^8.3.6` | Bundler y servidor de desarrollo |
| Tailwind CSS | `^4.3.5` | Único sistema de estilos, vía `@tailwindcss/vite` |
| Phaser | `^3.90.0` | Motor 2D: escenas, física arcade, tweens, input |
| Zustand | `^5.1.0` | Estado global + middleware `persist` sobre `localStorage` |
| WebAudio API | nativa | Síntesis de efectos y ambiente (`SoundFX`) |
| lucide-react | `^1.76.0` | Iconografía de la UI |

Los tokens visuales viven en un solo lugar (`src/index.css`) y Tailwind los
expone como utilidades (`bg-av-blue`, `text-av-yellow`, `font-display`, …):

```css
@import "tailwindcss";

@theme {
  --color-av-blue: #619bf2;
  --color-av-blue-deep: #00529b;
  --color-av-yellow: #f4ce0f;
  --color-av-cyan: #00e5ff;

  --font-display: "Ultra", "Rockwell", Georgia, serif;
  --font-body: "Inter", system-ui, "Segoe UI", Roboto, sans-serif;
}
```

Regla del equipo: **toda** la UI se estiliza con utilidades de Tailwind. No se
crean archivos `.css` por componente ni por pantalla.

### 1.3 Despliegue

El proyecto es una SPA estática: `npm run build` genera `dist/`, que es lo que
se publica. No hay backend ni variables de entorno.

- **URL de producción**: `https://<pendiente-de-publicar>.vercel.app`
  <!-- Reemplazar por la URL real del proyecto en Vercel. -->
- **Repositorio**: <https://github.com/torres02111998r/aquaVentura>

Notas de despliegue en Vercel:

| Ajuste | Valor |
| --- | --- |
| Framework preset | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Install command | `npm install` |
| Variables de entorno | Ninguna |

Como la navegación se resuelve por estado (`currentScreen`) y no por rutas, no
hacen falta rewrites de SPA. Los assets se sirven desde `public/assets/…` con
rutas absolutas, por lo que el juego funciona igual en local y en producción.

---

## 2. Arquitectura desacoplada: UI + motor de juego

### 2.1 El problema

React es **declarativo**: describe el estado y vuelve a renderizar. Phaser es
**imperativo**: crea objetos, actualiza posiciones en cada frame y destruye
recursos a mano. Mezclarlos produce dos fallos clásicos:

1. React re-renderiza el canvas y Phaser pierde el contexto.
2. La escena empieza a importar componentes de React (o al revés) y el motor se
   vuelve imposible de reemplazar o de testear.

La solución aplicada es **no compartir código, compartir eventos**.

```text
┌──────────────────────────────┐        ┌──────────────────────────────┐
│  Capa React (declarativa)    │        │  Capa Phaser (imperativa)    │
│                              │        │                              │
│  App.jsx                     │        │  Level1Scene … Level4Scene   │
│  GameFrame / TopHUD          │        │  física, sprites, tweens     │
│  ToolsSidebar                │        │  input WASD / flechas        │
│  RepairKitModal              │        │  reglas del nivel            │
│  EstimateModal               │        │                              │
└───────────┬──────────────────┘        └───────────┬──────────────────┘
            │                                       │
            │        EventBus (Phaser.Events.EventEmitter)
            └───────────────►  eventos  ◄───────────┘
            │                                       │
            └──────────►  useGameStore (Zustand + persist)
```

### 2.2 El canal único: `EventBus`

`src/game/EventBus.js` es todo el contrato entre las dos capas:

```js
import Phaser from 'phaser';

/**
 * Single communication channel between the Phaser canvas and the React layer.
 *
 * Phaser scenes emit gameplay events here; React components (HUD, modals,
 * screens) subscribe to them and vice versa. Neither side imports the other,
 * which keeps the rendering engine swappable and the UI testable in isolation.
 */
export const EventBus = new Phaser.Events.EventEmitter();

export default EventBus;
```

### 2.3 Sentido motor → UI

La escena no toca React: emite. Por ejemplo, `Level1Scene.emitState()` publica el
estado de la partida cada vez que algo relevante cambia:

```js
emitState() {
  const perdidaDiaria = this.leakTotal();

  EventBus.emit("game:state", {
    perdidaDiaria,
    cargasDetector: this.detectorCharges,
    detectorActive: this.detectorOn,
    openTaps: this.openTaps(),
    leaksRepaired: this.repaired.size,
    missionText: this.currentMission(),
  });

  this.meterText?.setText(`${Math.round(perdidaDiaria)} L/día`);
}
```

`PhaserGame.jsx` es el **adaptador**: monta el juego, se suscribe al bus y traduce
los eventos a estado global. Ninguna pantalla conoce Phaser.

```js
const onState = (payload) =>
  patchGame({
    ...(payload.perdidaDiaria !== undefined
      ? { perdidaDiaria: payload.perdidaDiaria }
      : {}),
    ...(payload.detectorCargas !== undefined ||
    payload.cargasDetector !== undefined
      ? { cargasDetector: payload.detectorCargas ?? payload.cargasDetector }
      : {}),
    ...(payload.objetivo
      ? { missionText: payload.objetivo }
      : payload.missionText
        ? { missionText: payload.missionText }
        : {}),
    ...(payload.estrellas !== undefined
      ? { estrellasNivel: payload.estrellas }
      : {}),
    ...(payload.piezasKit ? { piezasKit: payload.piezasKit } : {}),
  });

EventBus.on("game:message", onMessage);
EventBus.on("game:state", onState);
EventBus.on("game:complete", onComplete);
EventBus.on("game:exit", onExit);
```

El `cleanup` del efecto es obligatorio: cada `on` tiene su `off` y el juego se
destruye con `game.destroy(true)`. Sin eso, cambiar de nivel deja escenas
fantasma escuchando eventos.

### 2.4 Sentido UI → motor

El modal de reparación decide si la pieza es correcta (lógica de inventario, que
es estado de aplicación) y le devuelve el veredicto a la escena, que solo
ejecuta la animación y el sonido:

```js
// RepairKitModal.jsx
const isCorrect = isRealLeak && correctId === pieceId;

if (isCorrect) {
  if (!custom) consumePiece(pieceId, false);
  addPuntos(20);
  EventBus.emit('game:repair-result', {
    objectId: request.objectId,
    success: true,
    pieceId,
  });
  ...
}

if (!custom) consumePiece(pieceId, true);
EventBus.emit('game:repair-result', {
  objectId: request.objectId,
  success: false,
  pieceId,
});
```

```js
// Level1Scene.js
bindEvents() {
  this.onRepairResult = (payload) => this.applyRepair(payload);
  this.onDetectorRequest = () => this.activateDetector();
  this.onEstimateSubmitted = () => this.handleEstimateSubmitted();

  EventBus.on("game:repair-result", this.onRepairResult);
  EventBus.on("game:detector-request", this.onDetectorRequest);
  EventBus.on("level1:estimate-submitted", this.onEstimateSubmitted);

  this.events.once("shutdown", () => {
    EventBus.off("game:repair-result", this.onRepairResult);
    ...
  });
}
```

### 2.5 Catálogo de eventos

| Evento | Emisor | Consumidor | Propósito |
| --- | --- | --- | --- |
| `game:state` | Escenas | `PhaserGame` | Estado de partida hacia el store |
| `game:message` | Escenas | `PhaserGame` | Diálogo de personajes en el HUD |
| `game:complete` | Escenas | `PhaserGame` | Fin de nivel → `LEVEL_SUMMARY` |
| `game:exit` | UI / escenas | `PhaserGame` | Volver al mapa |
| `game:request-repair` | Escenas | `RepairKitModal` | Abrir el kit con sus opciones |
| `game:repair-result` | `RepairKitModal` | Escenas | Resultado de la reparación |
| `game:repair-close` | Escenas | `RepairKitModal` | Cerrar el kit por evento |
| `game:detector-request` | UI | Escenas | Activar el detector |
| `level1:estimate-request` / `-submitted` | Escena / UI | UI / Escena | Estimación del Nivel 1 |
| `level2:estimate-request` / `-submitted` | Escena / UI | UI / Escena | Estimación del Nivel 2 |
| `level4:estimate-submitted` | UI | Escena | Estimación inicial del Nivel 4 |
| `level3:hud`, `level3:hud-end`, `level3:neighbor`, `level3:repair-request` | Escena 3 | UI | HUD y eventos propios del corte |
| `level4:hud`, `level4:hud-request`, `level4:hud-end`, `level4:incident`, `level4:summary` | Escena 4 | UI | Reloj, río, imprevisto y reporte final |
| `game:level1-failed` / `game:level2-failed` | Escenas | `PhaserGame` | Derrota por recursos agotados |

### 2.6 Estado global con Zustand y persistencia

`src/store/useGameStore.js` concentra el estado compartido. La decisión clave es
**qué se persiste y qué no**:

```js
export const useGameStore = create(
  persist(
    (set, get) => ({
      currentScreen: 'HOME',
      ...
      patchGame: (partial) => set(partial),
      consumePiece: (pieceId, wrong = false) => { ... },
      setEstrellas: (nivel, estrellas) => { ... },
    }),
    {
      name: 'aquaventura-progress',
      version: 1,
      /**
       * Only aggregated progress is persisted. The in-progress match state
       * (tanque, factura, caudalRio, perdidaDiaria, cargasDetector, piezasKit,
       * estimacionJugador, missionText) lives outside persistence on purpose.
       */
      partialize: (state) => ({
        nivelesAbiertos: state.nivelesAbiertos,
        estrellasPorNivel: state.estrellasPorNivel,
        puntos: state.puntos,
        insignias: state.insignias,
        reto7Dias: state.reto7Dias,
      }),
    },
  ),
);
```

Consecuencias de diseño:

- El progreso agregado (niveles abiertos, mejores estrellas, puntos, insignias y
  compromisos del reto de 7 días) sobrevive a un `F5` en `localStorage`.
- El estado de la partida en curso **no** se persiste: recargar equivale a
  empezar el nivel, y no queda un guardado corrupto a medio juego.
- `setEstrellas` nunca baja un resultado (`Math.max`), así que repetir un nivel
  no empeora el récord.

---

## 3. Estructura de carpetas

```text
aquaVentura/
├─ docs/
│  ├─ DocumentoGeneralAquaventura.md     # Marco del proyecto y alcance
│  └─ GDD Aquaventura.docx.md            # Game Design Document (referencia de diseño)
│
├─ public/
│  └─ assets/
│     ├─ Characters/                     # Sprites de personajes del mapa
│     │  ├─ tato.png  luz.png  efrain.png  dog.png  character-female-d.png
│     ├─ portraits/                      # Retratos para HUD y pantallas
│     │  ├─ inspector.png  inspector_sheet.png   # Hoja de animación del Inspector
│     │  ├─ tato.png  luz.png  mateo.png  hernan.png  efrain.png  valentina.png
│     ├─ furniture/                      # Mobiliario del corte de la casa
│     │  ├─ cocina.png  lavamanos.png  inodoro.png  ducha.png
│     ├─ Plants/                         # Vegetación del patio
│     │  ├─ tree.png  bush1..3.png  flower1..4.png
│     ├─ tol/                            # Herramientas del Nivel 2
│     │  ├─ key.png  key2.png  pliers.png  shovel.png  pica.png  club.png  marhsy.png
│     ├─ level3/                         # Recursos exclusivos del Nivel 3
│     │  ├─ casa.jpeg  vecino.png  Inspector.png  inspector_sheet.png
│     │  └─ sounds/                      # Audio del corte (mp3)
│     ├─ Yard/                           # Tileset del escenario exterior
│     │  └─ rpgTile000.png … rpgTileNNN.png
│     └─ Logo_pantalla_1_transparent.png
│
└─ src/
   ├─ main.jsx                           # Punto de entrada de React
   ├─ App.jsx                            # Router por estado (switch sobre currentScreen)
   ├─ index.css                          # Tailwind v4 + tokens de diseño (@theme)
   │
   ├─ components/                        # Capa declarativa: no conoce Phaser
   │  ├─ common/
   │  │  └─ CharacterAvatar.jsx           # Retrato reutilizable con fallback
   │  ├─ hud/
   │  │  ├─ GameFrame.jsx                 # Marco persistente del nivel jugable
   │  │  ├─ TopHUD.jsx                    # Medidores, objetivo y progreso
   │  │  └─ ToolsSidebar.jsx              # Detector, kit y radio de Tato
   │  ├─ modals/
   │  │  ├─ EstimateModal.jsx             # Estimación de litros/día
   │  │  └─ RepairKitModal.jsx            # Elección y validación de piezas
   │  └─ screens/
   │     ├─ HomeScreen.jsx  IntroScreen.jsx  InstructionsScreen.jsx
   │     ├─ CastScreen.jsx  MapScreen.jsx  BriefingScreen.jsx
   │     ├─ LevelSummaryScreen.jsx  SpeechBubble.jsx
   │
   ├─ game/                              # Capa imperativa: motor
   │  ├─ EventBus.js                     # Único canal React ⇄ Phaser
   │  ├─ PhaserGame.jsx                  # Monta/destruye Phaser y adapta eventos
   │  ├─ scenes/
   │  │  ├─ Level1Scene.js               # La casa Ortiz
   │  │  ├─ Level2Scene.js               # El patio
   │  │  ├─ Level3Scene.js               # El día del corte
   │  │  └─ Level4Scene.js               # La cuadra
   │  ├─ data/                           # Datos puros: sin lógica de render
   │  │  ├─ level1Data.js                # LEVEL1, LAYOUT, FIXTURES, KIT_PIECES, líneas
   │  │  ├─ level2Data.js                # LEVEL2, MISIONES, FUGAS_VISIBLES, herramientas
   │  │  └─ level4Data.js                # LEVEL4, LEVEL4_HOUSES, PIEZA_NOMBRES
   │  └─ utils/
   │     └─ SoundFX.js                   # Sintetizador WebAudio (singleton)
   │
   ├─ hooks/
   │  ├─ useLevel3Hud.js                 # Suscripción al HUD del Nivel 3
   │  └─ useLevel4Hud.js                 # Suscripción al HUD del Nivel 4
   │
   └─ store/
      └─ useGameStore.js                 # Zustand + persist (progreso del jugador)
```

Criterio de separación: `game/data/` contiene **solo datos** (números, textos,
coordenadas); `game/scenes/` contiene el comportamiento; `components/` contiene
la presentación. Un archivo de datos no importa Phaser y una escena no importa
componentes de React.

---

## 4. Programación orientada a objetos en el proyecto

### 4.1 Herencia: `extends Phaser.Scene`

Las cuatro escenas heredan de `Phaser.Scene`. No se reimplementa el motor: se
especializa su ciclo de vida.

```js
export default class Level1Scene extends Phaser.Scene {
  constructor() {
    super("Level1Scene");   // la key registrada en Phaser
  }

  init() { /* reinicia el estado de la partida */ }
  preload() { /* carga de assets */ }
  create() { /* construcción del mundo */ }
  update(time, delta) { /* lógica por frame */ }
}
```

El ciclo de vida lo invoca Phaser, no nosotros:

| Método | Cuándo se ejecuta | Qué hacemos en él |
| --- | --- | --- |
| `constructor()` | Al instanciar la escena | Registrar la key con `super()` |
| `init()` | Antes de `preload`, en cada arranque | Reiniciar estado (`this.repaired`, `this.detectorCharges`, …) |
| `preload()` | Antes de crear objetos | `this.load.image/spritesheet/audio` |
| `create()` | Una vez construido el mundo | Dibujar escenario, sprites, input, `bindEvents()` |
| `update(time, delta)` | Cada frame | Movimiento, temporizadores, victoria/derrota |

`Level1Scene.create()` es un buen resumen de la composición por herencia: el
método sobrescrito arma el nivel llamando a sus propios métodos internos.

```js
create() {
  this.cameras.main.setBackgroundColor("#0b2a4a");
  this.physics.world.setBounds(0, 0, LAYOUT.world.width, LAYOUT.world.height);

  this.buildFallbackTextures();
  this.drawSky();
  this.drawRoof();
  this.drawHouse();
  this.drawExterior();
  this.drawStairs();
  this.buildFurniture();
  this.buildFixtures();
  this.buildLuz();
  this.buildMeter();
  this.buildDetectorLayer();
  this.buildPlayer();
  this.buildPrompt();
  this.buildGuide();
  this.buildInput();
  this.bindEvents();

  this.refreshFixtureVisuals();
  this.emitState();
}
```

Ventaja concreta: si mañana se agrega `Level5Scene`, se hereda el mismo contrato
(`preload`/`create`/`update`) y el resto del sistema no cambia. `PhaserGame.jsx`
solo necesita saber qué clase instanciar:

```js
scene:
  nivelActual === 1 ? [Level1Scene]
  : nivelActual === 2 ? [Level2Scene]
  : nivelActual === 3 ? [Level3Scene]
  : nivelActual === 4 ? [Level4Scene]
  : [Level1Scene],
```

### 4.2 Encapsulamiento: estado interno de cada escena

La escena es un objeto con **su** estado. Nadie fuera de ella lee `this.fugas` o
`this.perdidaDiaria` directamente: lo que sale es un evento con la forma
acordada.

`Level1Scene.init()` declara el estado de una partida:

```js
init() {
  this.failedLoads = new Set();

  this.floor = "ground";
  this.completed = false;
  this.meterVerified = false;

  this.enteredHouse = false;
  this.hasMetLuz = false;
  this.awaitingEstimate = false;
  this.estimateDone = false;
  this.inputLocked = false;
  this.transitioning = false;
  this.defeatShown = false;

  this.detectorOn = false;
  this.detectorCharges = LEVEL1.detectorCharges;
  this.detectorTimer = null;

  this.repaired = new Set();
  this.closedTaps = new Set();
  this.identified = new Set();
}
```

Ese estado se manipula mediante métodos con una única responsabilidad. Los
métodos internos no se exportan ni se llaman desde React:

```js
openTaps() {
  return FIXTURES.filter(
    (fixture) => fixture.hasTap && !this.closedTaps.has(fixture.id),
  ).length;
}

remainingLeaks() {
  return FIXTURES.filter(
    (fixture) => fixture.hasLeak && !this.repaired.has(fixture.objectId),
  ).length;
}

currentMission() {
  if (this.meterVerified) return "Nivel completado";
  if (this.awaitingEstimate) return "Estima cuánta agua se pierde al día";
  if (!this.enteredHouse) return LEVEL1.missionText;
  if (this.openTaps() > 0) return "Cierra las llaves abiertas";
  if (this.remainingLeaks() > 0) return "Busca de dónde gotea";
  return "Vuelve al medidor y verifica";
}
```

`remainingLeaks()` es el ejemplo más claro de encapsulamiento útil: la UI nunca
recorre `FIXTURES` ni conoce los `Set` internos; pregunta por el resultado.

El mismo patrón aparece en el Nivel 2, donde cada escena encapsula sus propias
colecciones (`this.fugasAudio`, `this.escondites`, `this.misiones`,
`this.inv`) y expone cálculos derivados:

```js
// Level2Scene.js
abrirKit({ id, label, correcta, hint, alExito }) {
  // Solo la fuga enterrada usa piezas del kit (abrazadera)
  const esFugaEnterrada = id === FUGA_ENTERRADA.id;

  if (esFugaEnterrada) {
    const stock = this.piezasKit[correcta] ?? 0;
    if (stock <= 0) {
      this.mostrarMensaje('No te quedan abrazaderas en el kit.');
      return;
    }
  } else if (this.inv.size === 0) {
    this.mostrarMensaje('Primero busca herramientas bajo árboles y arbustos.');
    return;
  }

  this.reparacionPendiente = { id, alExito };
  this.modalAbierto = true;

  EventBus.emit('game:request-repair', { objectId: id, kind: 'leak', label, pieces, correct: correcta, hint, hideExit: true });
}
```

`this.reparacionPendiente` y `this.modalAbierto` son estado privado de la escena:
React no los ve, solo recibe la petición de abrir el kit.

### 4.3 Cálculos derivados: `calcularEstrellas()` y `verificarVictoria()`

Las reglas de puntaje no viven en el store ni en los componentes: viven en la
escena, que es quien conoce el desempeño real de la partida.

```js
calcularEstrellas() {
  // 1★: fuga enterrada reparada + medidor quieto
  const base = this.enterrada.arreglada ? 1 : 0;

  // 2★: reutilizó agua en al menos 2 de 3 tareas
  const tareasConReutilizar = this.contarTareasConReutilizar();
  const estrella2 = tareasConReutilizar >= LEVEL2.metaReutilizacion ? 1 : 0;

  // 3★: estimación dentro del ±15% de 60 L Y 0 piezas perdidas
  const estimacionOK =
    this.estimacionJugador !== null &&
    Math.abs(this.estimacionJugador - LEVEL2.estimacionReal) / LEVEL2.estimacionReal <= LEVEL2.margenEstimacion;
  const estrella3 = estrella2 && estimacionOK && this.piezasPerdidas === 0 ? 1 : 0;

  return base + estrella2 + estrella3;
}

verificarVictoria() {
  const tareasPrincipales = this.misiones.filter((m) => m.id !== 'medidor' && m.id !== 'excavar');
  const todasTareasHechas = tareasPrincipales.every((m) => m.completada);

  if (this.enterrada.arreglada && todasTareasHechas && this.medidorVerificado) {
    this.terminarNivel(true);
  }
}
```

La escena calcula y publica; el store solo guarda el mejor resultado; la UI solo
lo muestra.

### 4.4 Composición y utilidades encapsuladas: `SoundFX`

No todo se resuelve por herencia. Para el audio se usa una **clase con una sola
instancia exportada**, que encapsula el `AudioContext`, el buffer de ruido y el
estado de desbloqueo:

```js
class SoundFXEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.unlocked = false;
  }

  ensureContext() {
    if (!isBrowser) return null;

    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;

      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  unlock() { /* satisface la política de autoplay del navegador */ }
  tone({ freq, endFreq, type, duration, volume }) { /* osciladores */ }
  noise({ duration, volume, filter, q }) { /* buffer de ruido */ }
}

export const SoundFX = new SoundFXEngine();
```

Las escenas y los componentes usan `SoundFX.playRepair()` o `SoundFX.playRadio()`
sin saber cómo se sintetiza el sonido ni cuándo se creó el contexto. Ese es el
punto del encapsulamiento: **el consumidor depende de la interfaz, no de la
implementación**.

---

## 5. Estructuras de datos y métodos de iteración

### 5.1 Configuración como datos, no como código

Las entidades del juego se declaran en `src/game/data/`. Esto permite ajustar
balance (litros, precios, coordenadas, textos) sin tocar la lógica de las
escenas.

**`MISIONES`** (`level2Data.js`): cada tarea del patio con sus tres métodos
posibles y su costo.

```js
export const MISIONES = [
  {
    id: 'moto',
    label: 'Lavar la moto de Don Efraín',
    opciones: [
      { metodo: 'manguera', litros: 60, factura: 6, rio: -1, texto: '...' },
      { metodo: 'cubeta', litros: 15, factura: 2, rio: 0, texto: '...' },
      { metodo: 'reutilizar', litros: 0, factura: 0, rio: 1, texto: '...' },
    ],
  },
  // plantas, piso, lavadora, medidor, excavar…
];
```

**`FUGAS_VISIBLES` y `FUGA_ENTERRADA`** (`level2Data.js`): la fuga visible
declara qué herramienta la repara; la enterrada, qué pieza del kit consume.

```js
export const FUGAS_VISIBLES = [
  {
    id: 'fuga-pared',
    x: 880,
    y: 262,
    herramienta: 'key',
    label: 'Fuga de la pared',
    hint: 'Esa herramienta no encaja. La tuerca de la pared pide una llave plana.',
  },
];

export const FUGA_ENTERRADA = {
  id: 'fuga-enterrada',
  label: 'Tubería enterrada',
  perdidaDia: 60,
  piezaCorrecta: 'abrazadera',
  hint: '...',
};
```

**`KIT_PIECES`** (`level1Data.js`): el orden del arreglo es, literalmente, el
orden en que el modal muestra las piezas.

```js
export const KIT_PIECES = [
  { id: 'empaque', name: 'Empaque' },
  { id: 'flotador', name: 'Flotador' },
  { id: 'cinta', name: 'Cinta sellante' },
  { id: 'abrazadera', name: 'Abrazadera' },
];
```

**`FIXTURES`** (`level1Data.js`): cada artefacto declara si tiene llave, si tiene
fuga, cuánto pierde y qué pieza la sella.

```js
{
  id: 'sanitario',
  objectId: 'sanitario',
  kind: 'leak',
  label: 'Sanitario',
  room: 'inodoro',
  hasTap: false,
  hasLeak: true,
  silent: true,
  perdidaDia: 40,
  piezaCorrecta: 'flotador',
  hint: 'El flotador es lo que corta el agua del sanitario.',
}
```

**Elenco** (`CastScreen.jsx`) y **tonos de retrato** (`CharacterAvatar.jsx`): dos
objetos/arreglos que alimentan el render sin condicionales por personaje.

```js
const CAST = [
  { id: 'tato', name: 'Tato', role: 'Plomero jubilado', line: 'Con todo cerrado, la aguja no debería moverse.' },
  { id: 'luz', name: 'Luz', role: 'Mamá de los Ortiz', line: '¡Aquí no se desperdicia nada!' },
  { id: 'hernan', name: 'Hernán', role: 'Papá de los Ortiz', line: '...' },
  // mateo, efrain, valentina
];

const TONES = {
  inspector: "from-[#0E76A8] to-[#083b57]",
  tato: "from-[#1557B0] to-[#0b2740]",
  luz: "from-[#f59e0b] to-[#b45309]",
};
```

### 5.2 `.map()` — transformar datos en interfaz

Renderizado de tarjetas del elenco (`CastScreen.jsx`):

```jsx
{CAST.map((person) => {
  const active = person.id === selectedId;
  return (
    <button
      key={person.id}
      type="button"
      onClick={() => setSelectedId(active ? null : person.id)}
      aria-pressed={active}
    >
      <CharacterAvatar id={person.id} name={person.name} size="3xl" ring={active} />
      <span>{person.name}</span>
      <span>{person.role}</span>
    </button>
  );
})}
```

Renderizado de niveles en el mapa (`MapScreen.jsx`):

```jsx
{LEVELS.map((level) => (
  <LevelHouse
    key={level.id}
    level={level}
    unlocked
    stars={Math.min(Math.max(estrellasPorNivel[level.id - 1] ?? 0, 0), 3)}
    onPlay={() => playLevel(level.id)}
  />
))}
```

Construcción de datos derivados (`level1Data.js`), donde `LEAKS` se obtiene de
`FIXTURES` en lugar de duplicarse a mano:

```js
export const LEAKS = FIXTURES.filter((fixture) => fixture.hasLeak).map(
  (fixture) => ({
    id: fixture.objectId,
    label: fixture.label,
    room: fixture.room,
    x: fixture.x,
    y: fixture.y,
    perdidaDia: fixture.perdidaDia,
    piezaCorrecta: fixture.piezaCorrecta,
    hint: fixture.hint,
  }),
);
```

Y en el motor, `map` genera los sprites de un arreglo de configuración:

```js
// Level2Scene.js — matas del patio
this.matas = datos.map((d, i) => {
  const img = this.add.image(d.x, d.y, d.k).setDisplaySize(45, 45).setDepth(2).setAlpha(0.7);
  this.tweens.add({ targets: img, angle: 8, duration: 1000, yoyo: true, repeat: -1, delay: i * 200 });
  return { img, regada: false };
});
```

### 5.3 `.filter()` — quedarse con el subconjunto relevante

Contar llaves abiertas y fugas pendientes (`Level1Scene.js`):

```js
openTaps() {
  return FIXTURES.filter(
    (fixture) => fixture.hasTap && !this.closedTaps.has(fixture.id),
  ).length;
}

remainingLeaks() {
  return FIXTURES.filter(
    (fixture) => fixture.hasLeak && !this.repaired.has(fixture.objectId),
  ).length;
}
```

Contar tareas con agua reutilizada para la segunda estrella (`Level2Scene.js`):

```js
contarTareasConReutilizar() {
  return this.misiones
    .filter((m) => m.id !== 'lavadora' && m.id !== 'medidor' && m.id !== 'excavar')
    .filter((m) => m.metodoElegido === 'reutilizar').length;
}
```

Filtrar recursos disponibles en el kit antes de mostrarlos:

```js
const piezasInventario = HERRAMIENTAS_INVENTARIO.filter((h) => this.inv.has(h.id)).map((h) => ({
  id: h.id,
  name: h.name,
  stock: 1,
}));
```

### 5.4 `.find()` — buscar la primera coincidencia

Localizar una pieza por `id` sin recorrer el arreglo a mano
(`RepairKitModal.jsx`):

```js
const stock = pieces.find((piece) => piece.id === pieceId)?.stock ?? 0;
if (stock <= 0) {
  setHint(TATO_LINES.noStock);
  return;
}
```

Buscar la primera llave abierta para guiar al jugador (`Level1Scene.js`):

```js
const tap = FIXTURES.find((f) => f.hasTap && !this.closedTaps.has(f.id));
if (tap) {
  return { x: tap.x, y: tap.y - 54, floor: tap.floor, label: "Cierra la llave" };
}
```

Resolver una herramienta encontrada (`Level2Scene.js`):

```js
const herramienta = HERRAMIENTAS_INVENTARIO.find((h) => h.id === herramientaId);
const i = HERRAMIENTAS_INVENTARIO.findIndex((h) => h.id === herramientaId);
if (!herramienta || i < 0) return;
```

### 5.5 `.some()` — ¿existe al menos uno?

Preguntar si queda algún escondite sin revisar, sin necesidad de contarlos
(`Level2Scene.js`):

```js
const esconditesPendientes = this.escondites?.some((e) => !e.revisado);
```

### 5.6 `.every()` — ¿se cumple en todos?

Validar que **todas** las tareas estén completas antes de declarar victoria
(`Level2Scene.js`):

```js
const tareasPrincipales = this.misiones.filter((m) => m.id !== 'medidor' && m.id !== 'excavar');
const todasTareasHechas = tareasPrincipales.every((m) => m.completada);

if (this.enterrada.arreglada && todasTareasHechas && this.medidorVerificado) {
  this.terminarNivel(true);
}
```

Detectar que el kit está vacío (`Level1Scene.js`):

```js
const kit = useGameStore.getState().piezasKit ?? {};
const kitEmpty = KIT_PIECES.every((piece) => (kit[piece.id] ?? 0) <= 0);
```

Y en el Nivel 3, que las cuatro tareas del corte estén hechas:

```js
const nocheCompleta =
  ['alimentos', 'higiene', 'sanitario', 'limpieza'].every((id) => this.tareasHechas.has(id)) &&
  this.aguaGrisUsada >= 25;
```

### 5.7 `.forEach()` — ejecutar un efecto por elemento

Construir el escenario y registrar zonas de interacción
(`Level1Scene.js`):

```js
FIXTURES.forEach((fixture) => {
  if (!fixture.puddleRef) return;
  const wet = this.isWet(fixture) || fixture.alwaysWet;
  const revealed = !fixture.silent || this.identified.has(fixture.id) || this.detectorOn;
  fixture.puddleRef.setVisible(wet && revealed);
});
```

Crear una fuga visible por cada entrada de configuración (`Level2Scene.js`):

```js
FUGAS_VISIBLES.forEach((f) => this.crearFugaVisible(f));
```

### 5.8 `.reduce()` — colapsar un arreglo en un valor

Calcular la pérdida total en L/día sumando solo las fugas activas
(`Level1Scene.js`):

```js
leakTotal() {
  return FIXTURES.reduce((total, fixture) => {
    if (!fixture.hasLeak) return total;
    if (this.repaired.has(fixture.objectId)) return total;
    return total + fixture.perdidaDia;
  }, 0);
}
```

### 5.9 Aleatoriedad controlada: `Phaser.Utils.Array.Shuffle`

Las herramientas del Nivel 2 se reparten en posiciones **fijas y conocidas**
(siete escondites), pero el **orden** se baraja en cada partida. Así el jugador
no memoriza dónde está cada herramienta y el escenario sigue siendo válido:

```js
crearEscondites() {
  const puntos = [
    { x: 110, y: 225 },
    { x: 850, y: 225 },
    { x: 300, y: 225 },
    { x: 550, y: 225 },
    { x: 750, y: 235 },
    { x: 50, y: 440 },
    { x: 910, y: 440 },
  ];

  const idsHerramientas = HERRAMIENTAS_INVENTARIO.map((h) => h.id);
  const orden = Phaser.Utils.Array.Shuffle([...idsHerramientas]);

  this.escondites = [];

  puntos.forEach((p, i) => {
    const herramienta = orden[i];
    if (!herramienta) return;   // más puntos que herramientas

    const e = { ...p, herramienta, revisado: false };
    this.escondites.push(e);
    ...
  });
}
```

Aleatoriedad real de `Math.random()` se usa solo donde el resultado es puramente
estético: el buffer de ruido del sintetizador (`SoundFX.js`).

```js
const length = Math.floor(ctx.sampleRate * 0.5);
const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
const data = buffer.getChannelData(0);
for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
```

---

## 6. Estructuras de control

### 6.1 Condicionales: validación de la pieza correcta

El caso más representativo está en `RepairKitModal.jsx`. La decisión no es "¿hay
una pieza?", sino "¿esta pieza corresponde a esta fuga y esta fuga es real?":

```js
const leak = LEAKS.find((item) => item.id === request.objectId) ?? null;
const isRealLeak = request.kind === 'leak' && (custom || Boolean(leak));
const correctId = request.correct ?? leak?.piezaCorrecta;
const isCorrect = isRealLeak && correctId === pieceId;

if (isCorrect) {
  if (!custom) consumePiece(pieceId, false);
  addPuntos(20);
  EventBus.emit('game:repair-result', { objectId: request.objectId, success: true, pieceId });
  ...
  return;
}

if (!custom) consumePiece(pieceId, true);
EventBus.emit('game:repair-result', { objectId: request.objectId, success: false, pieceId });

if (isRealLeak) setHint(request.hint ?? leak?.hint ?? TATO_LINES.wrongPiece);
else if (request.kind === 'false') setHint(FALSE_ALARM.hint);
else setHint(TATO_LINES.wrongPiece);
```

Tres decisiones encadenadas:

1. `empaque` sella la llave de la cocina; `flotador` el sanitario; `cinta` la
   unión de la ducha; `abrazadera` la tubería enterrada del Nivel 2.
2. Reparar una falsa alarma (el lavamanos mojado) **también** gasta pieza: es el
   costo pedagógico de no confirmar antes de actuar.
3. Una pieza mal usada se pierde y bloquea la tercera estrella.

### 6.2 Condicionales: cálculo de estrellas con tolerancia del ±15%

La precisión de la estimación se evalúa con una comparación normalizada, no con
igualdad exacta:

```js
const estimacionOK =
  this.estimacionJugador !== null &&
  Math.abs(this.estimacionJugador - LEVEL2.estimacionReal) / LEVEL2.estimacionReal <= LEVEL2.margenEstimacion;
```

Con `estimacionReal = 60` y `margenEstimacion = 0.15`, el rango aceptado es
**51 a 69 L/día**. El mismo criterio se declara en los datos del Nivel 1
(`margenEstimacion: 0.15`), de modo que la regla es configurable y no está
hardcodeada en la escena.

### 6.3 Condicionales: victoria y derrota

Victoria: se exige el conjunto completo de condiciones (fuga reparada **y**
tareas **y** medidor verificado). Basta que una falle para no terminar.

```js
if (this.enterrada.arreglada && todasTareasHechas && this.medidorVerificado) {
  this.terminarNivel(true);
}
```

Derrota: se evalúan dos causas independientes y se emite el motivo para que la UI
explique qué pasó.

```js
checkDefeat() {
  if (this.defeatShown || this.completed || this.meterVerified) return;
  if (this.awaitingEstimate || this.inputLocked) return;
  if (this.remainingLeaks() === 0) return;

  const kit = useGameStore.getState().piezasKit ?? {};
  const kitEmpty = KIT_PIECES.every((piece) => (kit[piece.id] ?? 0) <= 0);
  const hiddenLeaks = FIXTURES.filter(
    (f) => f.hasLeak && !this.repaired.has(f.objectId) && !this.identified.has(f.id),
  ).length;
  const detectorExhausted = this.detectorCharges <= 0 && hiddenLeaks > 0;

  if (!kitEmpty && !detectorExhausted) return;

  this.defeatShown = true;
  this.inputLocked = true;
  this.player.setVelocity(0, 0);
  this.stopWalk();
  this.say("Tato", TATO_LINES.failed);

  EventBus.emit("game:level1-failed", {
    reason: kitEmpty ? "kit" : "detector",
    leaks: this.remainingLeaks(),
  });
}
```

Detalle importante: las primeras guardas (`defeatShown`, `inputLocked`, …) evitan
re-emitir la derrota en cada frame. `update()` se ejecuta 60 veces por segundo;
sin esas guardas, el modal de derrota se dispararía en bucle.

### 6.4 Condicionales: movimiento por teclado

El control combina teclas (`WASD` y flechas) con click-to-move. El `if / else if
/ else` resuelve prioridades: primero las teclas, después el destino del clic,
después el reposo.

```js
const left = this.keys.left.isDown || this.cursors.left.isDown;
const right = this.keys.right.isDown || this.cursors.right.isDown;

let moving = false;

if (left && !right) {
  this.moveTargetX = null;
  this.player.setVelocityX(-WALK_SPEED);
  this.player.setFlipX(true);
  moving = true;
} else if (right && !left) {
  this.moveTargetX = null;
  this.player.setVelocityX(WALK_SPEED);
  this.player.setFlipX(false);
  moving = true;
} else if (this.moveTargetX !== null) {
  const dx = this.moveTargetX - this.player.x;
  if (Math.abs(dx) <= 4) {
    this.moveTargetX = null;
    this.player.setVelocityX(0);
  } else {
    const dir = Math.sign(dx);
    this.player.setVelocityX(dir * WALK_SPEED);
    this.player.setFlipX(dir < 0);
    moving = true;
  }
}
```

El bloqueo de input también es condicional: durante una estimación o una
transición, la escena anula la velocidad antes de leer el teclado.

```js
if (this.inputLocked || this.awaitingEstimate) {
  this.player.setVelocityX(0);
  this.stopWalk();
  this.prompt?.setVisible(false);
  return;
}
```

### 6.5 `switch`: navegación y fases

`App.jsx` usa `switch` sobre `currentScreen` porque es una máquina de estados
finita y plana:

```jsx
switch (currentScreen) {
  case 'HOME':
    return <HomeScreen />;
  case 'INTRO':
    return <IntroScreen />;
  case 'INSTRUCTIONS':
    return <InstructionsScreen />;
  case 'CAST':
    return <CastScreen />;
  case 'MAP':
    return <MapScreen />;
  case 'BRIEFING':
    return <BriefingScreen />;
  case 'PLAYING':
    return (
      <GameFrame>
        <PhaserGame />
      </GameFrame>
    );
  case 'LEVEL_SUMMARY':
    return <LevelSummaryScreen />;
  default:
    return <UnimplementedScreen screen={currentScreen} />;
}
```

El Nivel 2 usa `switch` para traducir la fase actual a un texto de objetivo:

```js
objetivoActual() {
  switch (this.faseActual()) {
    case 1:
      return '1. Recoge herramientas bajo árboles y arbustos';
    case 2:
      return '2. Completa las 3 tareas del patio y atrapa agua de la lavadora';
    case 3:
      return '3. Usa el Detector y la pala para hallar la fuga enterrada';
    default:
      return '4. Revisa el Medidor para confirmar 0 fugas';
  }
}
```

Y el Nivel 4 lo usa para mapear un nombre de efecto a una secuencia de tonos:

```js
sfx(name) {
  switch (name) {
    case "meter":
      this.playTone(660, 0.08, "square", 0.06);
      this.playTone(880, 0.1, "square", 0.06, 0.08);
      break;
    case "scanStart":
      this.playTone(250, 0.6, "sawtooth", 0.05, 0, 900);
      break;
    case "win":
      [523, 659, 784, 1047].forEach((f, i) =>
        this.playTone(f, 0.2, "triangle", 0.16, i * 0.14),
      );
      break;
    case "lose":
      [440, 370, 311, 247].forEach((f, i) =>
        this.playTone(f, 0.28, "sawtooth", 0.1, i * 0.2),
      );
      break;
  }
}
```

### 6.6 Ciclos `for`: generación del escenario

El patio del Nivel 2 se dibuja con dos `for` anidados: 3 filas × 12 columnas de
baldosas. Es un patrón de rejilla, donde el índice define la coordenada.

```js
dibujarEscenario() {
  this.add.rectangle(480, 270, 960, 540, 0x75b85a).setDepth(0);

  // Patio de baldosas: 12 columnas x 3 filas, centrado
  const t = 64;
  for (let fila = 0; fila < 3; fila++) {
    for (let col = 0; col < 12; col++) {
      this.add.rectangle(128 + col * t, 300 + fila * t, t - 2, t - 2, 0xa9a9a9).setDepth(1);
    }
  }
}
```

También se usa para efectos con cantidad variable, como las gotas de riego:

```js
gotas(x, y, n) {
  for (let i = 0; i < n; i++) {
    const g = this.add.circle(x + Phaser.Math.Between(-18, 18), y, 3, 0x4cc3e6).setDepth(7);
    this.tweens.add({
      targets: g,
      y: y + 35,
      alpha: 0,
      duration: 500,
      delay: i * 60,
      onComplete: () => g.destroy(),
    });
  }
}
```

### 6.7 Sobre el uso de `while`

En el código actual **no se usa `while`**, y es una decisión deliberada. La
necesidad típica de `while` en un juego es "colocar N objetos sin solaparse"
(por ejemplo, generar escondites aleatorios hasta encontrar una posición libre).
Ese patrón tiene dos problemas:

- Puede no terminar (bucle infinito) si el espacio de posiciones se agota.
- Es no determinista: el mismo nivel se comporta distinto en cada partida y no
  se puede reproducir un bug.

El proyecto lo resuelve con **espacio discreto + barajado**, que es equivalente
en variedad y mucho más seguro:

```js
const puntos = [ { x: 110, y: 225 }, { x: 850, y: 225 }, /* … 7 puntos fijos */ ];
const orden = Phaser.Utils.Array.Shuffle([...idsHerramientas]);

puntos.forEach((p, i) => {
  const herramienta = orden[i];
  if (!herramienta) return;
  ...
});
```

El no-solapamiento está garantizado por construcción (los puntos ya son
distintos) y la variedad proviene del barajado. Si en el futuro se necesita
generación realmente procedural, el reemplazo correcto es un `while` **con cota
de iteraciones** y validación contra las posiciones ya usadas, no un `while`
abierto.

---

## 7. Instalación y ejecución local

Requisitos: **Node.js `^20.19.0` o `>=22.12.0`** (lo que exige Vite 8) y npm.

```bash
# 1. Instalar dependencias
npm install

# 2. Servidor de desarrollo con HMR (http://localhost:5173)
npm run dev

# 3. Build de producción en dist/
npm run build

# 4. Previsualizar el build antes de desplegar
npm run preview

# 5. Linter
npm run lint
```

Notas:

- No hay variables de entorno ni servicios externos. El juego funciona offline
  una vez instaladas las dependencias (las fuentes se cargan desde Google Fonts).
- Si el audio no suena al inicio, es la política de autoplay del navegador: el
  primer clic o tecla desbloquea el `AudioContext` (`SoundFX.unlock()`).
- El progreso se guarda en `localStorage` bajo la clave `aquaventura-progress`.
  Para empezar de cero: `localStorage.removeItem('aquaventura-progress')` desde
  la consola del navegador.

---

## 8. Documentación de referencia

| Documento | Contenido |
| --- | --- |
| `docs/GDD Aquaventura.docx.md` | Game Design Document: niveles, reglas, balance, guion y guía visual |
| `docs/DocumentoGeneralAquaventura.md` | Marco académico, alcance, ODS 6 y criterios de evaluación |

Las constantes de balance (`LEVEL1`, `LEVEL2`, `LEVEL4`, `LAYOUT`,
`LEVEL4_HOUSES`) son la implementación de las tablas del GDD. Si un número del
diseño cambia, se cambia en `src/game/data/` y no en las escenas.
