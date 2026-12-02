import Phaser from 'phaser';
import { EventBus } from '../EventBus';
import { SoundFX } from '../utils/SoundFX';
import {
  LEVEL2,
  MISIONES,
  FUGAS_VISIBLES,
  FUGA_ENTERRADA,
  TATO_LINES,
  LUZ_LINES,
  EFRAIN_LINES,
  HERRAMIENTAS_INVENTARIO,
} from '../data/level2Data';

/** Altura del Inspector en el patio (misma referencia que Level1Scene). */
const PLAYER_HEIGHT = 139;
/** Luz y Don Efraín: adultos un poco más altos que el Inspector. */
const NPC_HEIGHT = 150;
/** Balanceo de paso (squash vertical anclado en los pies). */
const STEP_SQUASH = 0.012;

export default class Level2Scene extends Phaser.Scene {
  constructor() {
    super('Level2Scene');
  }

  init() {
    this.failedLoads = new Set();
  }

  preload() {
    this.load.on('loaderror', (file) => {
      if (file?.key) this.failedLoads.add(file.key);
    });

    // Personajes (retratos para diálogos) + hoja de caminata del Inspector
    this.load.image('efrain', '/assets/portraits/efrain.png');
    this.load.image('luz', '/assets/portraits/luz.png');
    this.load.image('tato', '/assets/portraits/inspector.png');
    this.load.image('tato_sheet', '/assets/portraits/inspector_sheet.png');

    // Plantas
    this.load.image('bush1', '/assets/Plants/bush1.png');
    this.load.image('bush2', '/assets/Plants/bush2.png');
    this.load.image('bush3', '/assets/Plants/bush3.png');
    this.load.image('flower', '/assets/Plants/flower.png');
    this.load.image('flower1', '/assets/Plants/flower2.png');
    this.load.image('flower3', '/assets/Plants/flower3.png');
    this.load.image('flower4', '/assets/Plants/flower4.png');
    this.load.image('tree', '/assets/Plants/tree.png');

    // Herramientas de inventario (llaves, pala)
    this.load.image('key', '/assets/tol/key.png');
    this.load.image('key1', '/assets/tol/key2.png');
    this.load.image('pliers', '/assets/tol/pliers.png');
    this.load.image('shovel', '/assets/tol/shovel.png');
  }

  create() {
    // ---------- Estado del juego ----------
    this.inv = new Set();              // herramientas encontradas
    this.zonas = [];                   // zonas de interacción
    this.manguera = false;             // ¿manguera abierta?
    this.litros = 0;                   // agua gastada en tareas
    this.fugasArregladas = 0;          // fugas visibles arregladas (0-2)
    this.matasRegadas = 0;             // matas regadas (0-4)
    this.excavaciones = 3;             // cargas de pala
    this.terminado = false;
    this.derrotaEmitida = false;       // evita emitir la derrota más de una vez
    this.grifo = { x: 60, y: 250 };

    // Ritmo de pasos y goteo (audio)
    this.stepAccum = 0;
    this.dripAccum = 0;
    this.fase = undefined;

    // Estado de misiones
    this.misiones = MISIONES.map((m) => ({
      ...m,
      completada: false,
      metodoElegido: null,
    }));

    // Estado de la fuga enterrada
    this.enterrada = {
      x: 128 + 64 * Phaser.Math.Between(1, 10),
      y: 300 + 64 * Phaser.Math.Between(0, 2),
      descubierta: false,
      arreglada: false,
    };

    // Detector
    this.cargasDetector = LEVEL2.detectorCharges;
    this.detectorActivo = false;
    this.decisionesEficientesSeguidas = 0; // para recuperar carga

    // Piezas de kit y pérdidas
    this.piezasKit = { abrazadera: 1 };
    this.piezasPerdidas = 0;

    // Estimación del jugador (llegará vía EventBus desde PhaserGame)
    this.estimacionJugador = null;
    this.estimacionPedida = false;

    // Modal de reparación
    this.modalAbierto = false;
    this.reparacionPendiente = null;
    // El medidor confirma la victoria del patio
    this.medidorVerificado = false;

    // Límites de movimiento (solo patio). El sprite tiene origen en los pies,
    // así que el cuerpo (y los límites) van a la altura de los pies.
    this.physics.world.setBounds(0, 200, 960, 270);

    // Construir escena
    this.dibujarEscenario();
    this.crearEscondites();
    this.crearMatas();
    this.crearFugas();
    this.crearPersonajes();
    this.crearGrifoYManguera();
    this.crearZonasTareas();
    this.crearTato();
    this.crearMedidor();
    this.crearHUD();
    this.crearGuia();
    this.conectarModal();
    this.conectarEventosExternos();

    // Estado inicial del HUD (objetivo de la fase 1, detector y kit).
    this.verificarFase();

    // Manguera gasta 1 L/s
    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (this.manguera) {
          this.litros += 1;
          this.actualizarHUD();
        }
      },
    });

    // Pedir estimación inicial ANTES de empezar
    this.pedirEstimacionInicial();
  }

  // =====================================
  // ESTIMACIÓN INICIAL
  // =====================================
  pedirEstimacionInicial() {
    if (this.estimacionPedida) return;
    this.estimacionPedida = true;
    this.say('Tato', TATO_LINES.intro);
    // Pequeño delay para que se vea el intro y luego pedir estimación
    this.time.delayedCall(2500, () => {
      this.say('Tato', TATO_LINES.estimate);
      EventBus.emit('level2:estimate-request');
    });
  }

  // =====================================
  // EVENTOS EXTERNOS (desde React)
  // =====================================
  conectarEventosExternos() {
    // EstimateModal entrega un número; algunos HUD antiguos mandan { estimate }.
    // Normalizamos siempre para no mostrar "NaN L/día".
    this.onEstimateSubmitted = (payload) => {
      const crudo =
        typeof payload === 'number'
          ? payload
          : payload?.liters ?? payload?.litros ?? payload?.estimate;
      const litros = Math.round(Number(crudo) || LEVEL2.estimacionReal);

      this.estimacionJugador = litros;
      this.say('Tato', `${TATO_LINES.afterEstimate} (Dijiste: ${litros} L/día)`);
      this.actualizarHUD();
    };

    // Botón DETECTOR del HUD lateral: mismo camino que la tecla D.
    this.onDetectorRequest = () => this.usarDetector();

    EventBus.on('level2:estimate-submitted', this.onEstimateSubmitted);
    EventBus.on('game:detector-request', this.onDetectorRequest);

    this.events.once('shutdown', () => {
      EventBus.off('level2:estimate-submitted', this.onEstimateSubmitted);
      EventBus.off('game:detector-request', this.onDetectorRequest);
    });
  }

  // =====================================
  // MODAL DE REPARACIÓN (React)
  // =====================================
  conectarModal() {
    this.onResultadoReparacion = ({ objectId, success, cancel }) => {
      const p = this.reparacionPendiente;
      if (!p || p.id !== objectId) return;

      if (success) {
        this.modalAbierto = false;
        this.reparacionPendiente = null;
        p.alExito();
      } else if (cancel) {
        this.modalAbierto = false;
        this.reparacionPendiente = null;
        return;
      } else {
        // Pieza equivocada: el modal sigue abierto mostrando la pista.
        // Solo la fuga enterrada gasta piezas del kit, así que solo ella cuenta las pérdidas.
        if (objectId === FUGA_ENTERRADA.id) {
          this.piezasPerdidas++;
          this.emitirEstadoKit();
          this.say('Tato', TATO_LINES.wrongPiece);
        }
      }

      // Reparar consume recursos: es el momento de comprobar la derrota.
      this.verificarDerrota();
    };
    EventBus.on('game:repair-result', this.onResultadoReparacion);

    this.events.once('shutdown', () => {
      EventBus.off('game:repair-result', this.onResultadoReparacion);
      EventBus.emit('game:repair-close');
    });
  }

  abrirKit({ id, label, correcta, hint, alExito }) {
    // Solo la fuga enterrada usa piezas del kit (abrazadera)
    const esFugaEnterrada = id === FUGA_ENTERRADA.id;

    if (esFugaEnterrada) {
      const stock = this.piezasKit[correcta] ?? 0;
      if (stock <= 0) {
        this.mostrarMensaje('No te quedan abrazaderas en el kit.');
        return;
      }
    } else {
      // Fugas visibles: necesitan herramienta en inventario
      if (this.inv.size === 0) {
        this.mostrarMensaje('Primero busca herramientas bajo árboles y arbustos.');
        return;
      }
    }

    const piezasInventario = HERRAMIENTAS_INVENTARIO.filter((h) => this.inv.has(h.id)).map((h) => ({
      id: h.id,
      name: h.name,
      stock: 1,
    }));

    const pieces = esFugaEnterrada
      ? [
          // La abrazadera es la única pieza correcta; las herramientas
          // encontradas se ofrecen como opciones equivocadas.
          { id: 'abrazadera', name: 'Abrazadera', stock: this.piezasKit.abrazadera },
          ...piezasInventario,
        ]
      : piezasInventario;

    this.reparacionPendiente = { id, alExito };
    this.modalAbierto = true;

    EventBus.emit('game:request-repair', {
      objectId: id,
      kind: 'leak',
      label,
      pieces,
      correct: correcta,
      hint,
      hideExit: true,
    });
  }

  // =====================================
  // ESCENARIO
  // =====================================
  dibujarEscenario() {
    // Fondo césped
    this.add.rectangle(480, 270, 960, 540, 0x75b85a).setDepth(0);

    // Patio de baldosas: 12 columnas x 3 filas, centrado
    const t = 64;
    for (let fila = 0; fila < 3; fila++) {
      for (let col = 0; col < 12; col++) {
        this.add.rectangle(128 + col * t, 300 + fila * t, t - 2, t - 2, 0xa9a9a9).setDepth(1);
      }
    }

    // Árboles en las esquinas
    this.add.image(100, 120, 'tree').setDisplaySize(170, 190).setDepth(2);
    this.add.image(850, 120, 'tree').setDisplaySize(170, 190).setDepth(2);

    // Arbustos
    this.add.image(300, 150, 'bush1').setDisplaySize(120, 90).setDepth(2);
    this.add.image(550, 150, 'bush2').setDisplaySize(120, 90).setDepth(2);
    this.add.image(750, 180, 'bush3').setDisplaySize(120, 90).setDepth(2);
    this.add.image(40, 440, 'bush1').setDisplaySize(80, 60).setDepth(2);
    this.add.image(920, 440, 'bush2').setDisplaySize(80, 60).setDepth(2);
  }

  // =====================================
  // HERRAMIENTAS ESCONDIDAS
  // =====================================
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
      // Solo se crean escondites mientras queden herramientas por repartir.
      const herramienta = orden[i];
      if (!herramienta) return;

      const e = { ...p, herramienta, revisado: false };
      this.escondites.push(e);
      this.zonas.push({
        x: p.x,
        y: p.y,
        r: 80,
        label: 'Buscar',
        prioridad: 40,
        activo: () => !e.revisado,
        usar: () => {
          e.revisado = true;
          this.encontrar(e.herramienta, e.x, e.y);
        },
      });
    });
  }

  encontrar(herramientaId, x, y) {
    if (!herramientaId) return;

    const herramienta = HERRAMIENTAS_INVENTARIO.find((h) => h.id === herramientaId);
    const i = HERRAMIENTAS_INVENTARIO.findIndex((h) => h.id === herramientaId);
    if (!herramienta || i < 0) return;

    this.inv.add(herramientaId);
    const img = this.add.image(x, y, herramientaId).setDisplaySize(50, 50).setDepth(8);

    this.tweens.add({
      targets: img,
      y: y - 40,
      duration: 350,
      ease: 'Back.easeOut',
      onComplete: () =>
        this.tweens.add({
          targets: img,
          x: this.slots[i].x,
          y: this.slots[i].y,
          duration: 500,
          onComplete: () => {
            img.destroy();
            this.slots[i].clearTint().setAlpha(1);
          },
        }),
    });

    const util = {
      shovel: 'sirve para excavar',
      pliers: 'sirve para ajustar abrazadera',
      key: 'sirve para la fuga de la pared',
      key1: 'sirve para la fuga de la unión',
    };
    SoundFX.playRepair();
    this.mostrarMensaje(
      `Encontraste ${herramienta.name}${util[herramientaId] ? ': ' + util[herramientaId] : ''}.`
    );
    this.actualizarHUD();
  }

  // =====================================
  // MATAS (regar)
  // =====================================
  crearMatas() {
    const datos = [
      { x: 220, y: 235, k: 'flower' },
      { x: 400, y: 235, k: 'flower1' },
      { x: 620, y: 235, k: 'flower3' },
      { x: 780, y: 245, k: 'flower4' },
    ];
    this.matas = datos.map((d, i) => {
      const img = this.add.image(d.x, d.y, d.k).setDisplaySize(45, 45).setDepth(2).setAlpha(0.7);
      this.tweens.add({
        targets: img,
        angle: 8,
        duration: 1000,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1,
        delay: i * 200,
      });
      const mata = { img, regada: false };
      this.zonas.push({
        x: d.x,
        y: d.y + 20,
        r: 55,
        label: 'Regar',
        activo: () => !mata.regada,
        usar: () => this.regar(mata),
      });
      return mata;
    });
  }

  regar(mata) {
    if (!this.manguera) {
      this.mostrarMensaje('Primero toma la manguera en el grifo (izquierda).');
      return;
    }
    mata.regada = true;
    this.matasRegadas++;
    this.litros += 15;
    mata.img.setAlpha(1);
    this.add.ellipse(mata.img.x, mata.img.y + 24, 50, 16, 0x1f8fa8, 0.5).setDepth(1.5);
    this.tweens.add({ targets: mata.img, scale: mata.img.scale * 1.25, duration: 250, yoyo: true });
    this.gotas(mata.img.x, mata.img.y - 20, 6);
    this.mostrarMensaje('¡Mata regada! Gastó 15 L con manguera.');
    this.actualizarHUD();
  }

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

  // =====================================
  // FUGAS
  // =====================================
  crearFugas() {
    // Fugas con goteo audible (se desactivan al repararlas).
    this.fugasAudio = [];

    // Fugas visibles (pared y unión) — se reparan con herramientas del inventario
    FUGAS_VISIBLES.forEach((f) => this.crearFugaVisible(f));

    // Zona global para excavar (activa cuando tiene pala y no ha descubierto la fuga).
    // Prioridad baja a propósito: las zonas de tarea cercanas deben ganarle.
    this.zonas.push({
      x: 0,
      y: 0,
      r: 0,
      label: 'Excavar aquí',
      global: true,
      pesoGlobal: 60,
      activo: () =>
        this.inv.has('shovel') && !this.enterrada.descubierta && this.tato.y > 275,
      usar: () => this.excavar(),
    });
  }

  crearFugaVisible({ id, x, y, herramienta, label, hint }) {
    const charco = this.add.ellipse(x, y + 26, 50, 16, 0x1f8fa8, 0.6).setDepth(1.5);
    this.add.rectangle(x, y, 28, 10, 0x666666).setDepth(2);
    const gota = this.add.circle(x, y + 6, 4, 0x4cc3e6).setDepth(3);
    const tween = this.tweens.add({ targets: gota, y: y + 28, alpha: 0, duration: 700, repeat: -1 });
    const fuga = { arreglada: false };
    const audio = { x, y: y + 20, activa: true };
    this.fugasAudio.push(audio);

    this.zonas.push({
      x,
      y: y + 15,
      r: 55,
      label: 'Reparar',
      activo: () => !fuga.arreglada,
      usar: () =>
        this.abrirKit({
          id,
          label,
          correcta: herramienta,
          hint,
          alExito: () => {
            fuga.arreglada = true;
            audio.activa = false;
            tween.stop();
            gota.destroy();
            this.tweens.add({ targets: charco, alpha: 0, duration: 800 });
            SoundFX.playRepair();
            this.fugaReparada('Fuga reparada.');
          },
        }),
    });
  }

  excavar() {
    const e = this.enterrada;
    const piesY = this.tato.y;
    SoundFX.playValve();
    const d = Phaser.Math.Distance.Between(this.tato.x, piesY, e.x, e.y);

    if (d < 55) {
      e.descubierta = true;
      this.add.rectangle(e.x, e.y, 56, 56, 0x6b4a2f).setDepth(1.6);
      this.add.rectangle(e.x, e.y, 56, 12, 0x8a8a8a).setDepth(1.7);
      this.add.ellipse(e.x, e.y + 12, 36, 12, 0x1f8fa8, 0.7).setDepth(1.8);
      const g = this.add.circle(e.x, e.y + 8, 4, 0x4cc3e6).setDepth(3);
      const tw = this.tweens.add({ targets: g, y: e.y + 26, alpha: 0, duration: 600, repeat: -1 });

      this.mostrarMensaje('¡Ahí está! La tubería gotea. Usa la llave adecuada para ponerle la abrazadera.', 5000);

      this.zonas.push({
        x: e.x,
        y: e.y,
        r: 55,
        label: 'Reparar tubería',
        activo: () => !e.arreglada,
        usar: () =>
          this.abrirKit({
            id: FUGA_ENTERRADA.id,
            label: FUGA_ENTERRADA.label,
            correcta: FUGA_ENTERRADA.piezaCorrecta, // 'abrazadera'
            hint: FUGA_ENTERRADA.hint,
            alExito: () => {
              e.arreglada = true;
              tw.stop();
              g.destroy();
              this.fugaEnterradaReparada();
            },
          }),
      });
      this.verificarDerrota();
      return;
    }

    // Excavación fallida
    this.excavaciones--;
    this.add.rectangle(this.tato.x, this.tato.y, 40, 20, 0x6b4a2f).setDepth(1.6);
    if (this.excavaciones > 0) {
      this.mostrarMensaje(`Aquí no hay tubería. La señal estaba más lejos. Cargas: ${this.excavaciones}`);
    } else {
      this.excavaciones = 3;
      this.mostrarMensaje('Sin cargas. Descansas y recargas la pala: sigue la barra de señal.', 4000);
    }

    // Excavar consume una carga de pala: comprobar derrota.
    this.verificarDerrota();
  }

  fugaReparada(texto) {
    this.fugasArregladas++;
    this.mostrarMensaje(texto);
    this.actualizarHUD();
  }

  fugaEnterradaReparada() {
    // La abrazadera del kit se consume al sellar la fuga enterrada.
    this.piezasKit.abrazadera = Math.max(0, (this.piezasKit.abrazadera ?? 0) - 1);
    this.emitirEstadoKit();
    SoundFX.playRepair();
    this.say('Tato', TATO_LINES.allRepaired);
    this.verificarVictoria();

    // Si solo falta confirmar en el medidor, avisar al jugador.
    const tareasHechas = this.misiones
      .filter((m) => m.id !== 'medidor' && m.id !== 'excavar')
      .every((m) => m.completada);
    if (!this.terminado && tareasHechas && !this.medidorVerificado) {
      this.time.delayedCall(1500, () => {
        if (this.sys?.isActive() && !this.terminado) this.say('Tato', TATO_LINES.goMeter);
      });
    }
  }

  /** Emite el estado del kit para que el store refleje piezas y pérdidas. */
  emitirEstadoKit() {
    this.emitirEstado();
  }

  // =====================================
  // PERSONAJES (con líneas del data)
  // =====================================
  crearPersonajes() {
    const luz = this.crearNPC(450, 370, 'luz');
    const efrain = this.crearNPC(670, 370, 'efrain');

    [[luz, 300], [efrain, 600]].forEach(([p, retraso]) => {
      this.tweens.add({ targets: p, y: p.y - 6, duration: 900, ease: 'Sine.easeInOut', yoyo: true, repeat: -1, delay: retraso });
    });

    this.zonas.push({
      x: 450,
      y: 370,
      r: 80,
      label: 'Hablar con Luz',
      activo: () => true,
      usar: () => this.say('Luz', LUZ_LINES.intro),
    });
    this.zonas.push({
      x: 670,
      y: 370,
      r: 80,
      label: 'Hablar con Don Efraín',
      activo: () => true,
      usar: () => this.say('Don Efraín', EFRAIN_LINES.intro),
    });
  }

  /**
   * NPC con origen en los pies y escala proporcional al Inspector
   * (mantiene la relación de aspecto del retrato, sin deformar).
   */
  crearNPC(x, y, key) {
    const img = this.add.image(x, y, key).setOrigin(0.5, 1).setDepth(3);
    const source = this.textures.get(key).getSourceImage();
    if (source?.height) img.setScale(NPC_HEIGHT / source.height);
    return img;
  }

  // =====================================
  // GRIFO Y MANGUERA
  // =====================================
  crearGrifoYManguera() {
    const { x, y } = this.grifo;
    this.add.rectangle(x - 10, y + 10, 14, 40, 0x666666).setDepth(2);
    this.add.rectangle(x + 6, y - 6, 26, 10, 0x888888).setDepth(2);
    this.add.circle(x + 20, y - 6, 6, 0xc0392b).setDepth(2);

    this.hoseG = this.add.graphics().setDepth(3.5);

    this.zonas.push({
      x,
      y: y + 20,
      r: 60,
      label: 'Grifo',
      activo: () => true,
      usar: () => {
        this.manguera = !this.manguera;
        if (!this.manguera) this.hoseG.clear();
        this.mostrarMensaje(
          this.manguera
            ? 'Manguera abierta: cada segundo se gasta 1 L. ¡Riega rápido!'
            : 'Cerraste la llave y guardaste la manguera.'
        );
      },
    });
  }

  dibujarManguera() {
    this.hoseG.clear();
    if (!this.manguera) return;
    const p0 = new Phaser.Math.Vector2(this.grifo.x + 20, this.grifo.y - 6);
    const p2 = new Phaser.Math.Vector2(this.tato.x, this.tato.y - PLAYER_HEIGHT * 0.45);
    const c = new Phaser.Math.Vector2((p0.x + p2.x) / 2, Math.max(p0.y, p2.y) + 40);
    this.hoseG.lineStyle(5, 0x1f8fa8, 1);
    new Phaser.Curves.QuadraticBezier(p0, c, p2).draw(this.hoseG, 24);
  }

  // =====================================
  // ZONAS DE TAREAS DEL PATIO
  // =====================================
  crearZonasTareas() {
    const tareas = [
      { id: 'moto', x: 500, y: 445, label: 'Lavar la moto' },
      { id: 'plantas', x: 620, y: 445, label: 'Regar las plantas' },
      { id: 'piso', x: 740, y: 445, label: 'Fregar el patio' },
    ];

    tareas.forEach(({ id, x, y, label }) => {
      this.zonas.push({
        x,
        y,
        r: 55,
        label,
        activo: () => {
          const tarea = this.misiones.find((m) => m.id === id);
          return Boolean(tarea) && !tarea.completada;
        },
        usar: () => this.iniciarTarea(id),
      });
    });

    // Lavadora visible para la tarea de atrapar agua.
    this.add.rectangle(860, 425, 58, 70, 0xf1f5f9).setStrokeStyle(3, 0x64748b).setDepth(2.5);
    this.add.circle(860, 430, 20, 0x93c5fd).setStrokeStyle(3, 0x64748b).setDepth(2.6);
    this.add.rectangle(860, 400, 44, 10, 0xcbd5e1).setDepth(2.6);
    this.add.rectangle(860, 455, 44, 8, 0xcbd5e1).setDepth(2.6);

    this.zonas.push({
      x: 860,
      y: 445,
      r: 55,
      label: 'Atrapar agua',
      activo: () => {
        const tarea = this.misiones.find((m) => m.id === 'lavadora');
        return Boolean(tarea) && !tarea.completada;
      },
      usar: () => this.iniciarLavadora(),
    });
  }

  // =====================================
  // MEDIDOR
  // =====================================
  crearMedidor() {
    // Medidor visual (esquina superior derecha)
    this.add.circle(900, 80, 30, 0xffffff).setStrokeStyle(4, 0x174b70).setDepth(6);
    this.aguja = this.add.rectangle(900, 80, 3, 22, 0xdc2626).setOrigin(0.5, 1).setDepth(7);
    this.add.circle(900, 80, 4, 0x174b70).setDepth(8);
    this.add.text(900, 120, 'Medidor', { fontSize: '14px', color: '#ffffff', backgroundColor: '#174b70' }).setOrigin(0.5).setDepth(6);

    this.zonas.push({
      // La esfera está arriba, pero el trigger debe quedar dentro del patio
      // caminable (y+30 del jugador no baja de ~260): se activa al pie del medidor.
      x: 900,
      y: 240,
      r: 60,
      label: 'Ver medidor',
      prioridad: 20,
      activo: () => true,
      usar: () => this.verificarMedidor(),
    });
  }

  verificarMedidor() {
    const llavesCerradas = !this.manguera;
    const fugasVisiblesArregladas = this.fugasArregladas === FUGAS_VISIBLES.length;

    if (!llavesCerradas) {
      this.say('Tato', TATO_LINES.tapsClosed);
      return;
    }

    if (!fugasVisiblesArregladas) {
      this.mostrarMensaje('Aún hay fugas visibles. Repáralas primero.');
      return;
    }

    if (!this.enterrada.arreglada) {
      // La aguja sigue girando por la fuga enterrada
      this.say('Tato', TATO_LINES.meterStill);
      return;
    }

    // Todo arreglado: aguja quieta
    this.medidorVerificado = true;
    SoundFX.playMeterStop();
    this.say('Tato', TATO_LINES.goMeter);
    this.verificarVictoria();
  }

  // =====================================
  // DETECTOR (barrido suelo, frío-caliente)
  // =====================================
  usarDetector() {
    if (this.cargasDetector <= 0) {
      this.mostrarMensaje('No quedan cargas en el detector.');
      // Sin cargas y sin posibilidad de recuperarlas, la partida está perdida.
      this.verificarDerrota();
      return;
    }
    if (this.enterrada.descubierta) {
      this.mostrarMensaje('Ya encontraste la fuga enterrada.');
      return;
    }

    this.cargasDetector--;
    this.detectorActivo = true;
    SoundFX.playDetector();

    // Mostrar señal visual durante 10 segundos
    this.mostrarMensaje('Detector activo. Barrí el patio: la barra indica cercanía.', 10000);

    this.time.delayedCall(10000, () => {
      this.detectorActivo = false;
    });

    this.actualizarHUD();
    // El detector consume una carga: comprobar derrota.
    this.verificarDerrota();
  }

  // Recuperar 1 carga tras 2 decisiones eficientes seguidas
  registrarDecisionEficiente() {
    this.decisionesEficientesSeguidas++;
    if (this.decisionesEficientesSeguidas >= 2 && this.cargasDetector < LEVEL2.detectorCharges) {
      this.cargasDetector++;
      this.decisionesEficientesSeguidas = 0;
      this.mostrarMensaje(TATO_LINES.detectorRecovered, 3000);
      this.actualizarHUD();
    }
  }

  registrarDecisionIneficiente() {
    this.decisionesEficientesSeguidas = 0;
  }

  // =====================================
  // TAREAS CON ELECCIÓN DE MÉTODO (moto, plantas, piso)
  // =====================================
  iniciarTarea(tareaId) {
    const tarea = this.misiones.find((m) => m.id === tareaId);
    if (!tarea || tarea.completada) return;

    // Mostrar panel de elección (modal simple en Phaser)
    this.mostrarPanelEleccion(tarea);
  }

  mostrarPanelEleccion(tarea) {
    this.modalAbierto = true;
    const panel = this.add.container(480, 270).setDepth(40);
    const fondo = this.add.rectangle(0, 0, 960, 540, 0x03142b, 0.75).setInteractive();
    // El fondo debe agregarse primero para quedar debajo de los botones
    // y no tragarse sus eventos de puntero.
    panel.add(fondo);
    const g = this.add.graphics();
    g.fillStyle(0x03142b, 0.3).fillRoundedRect(-250, -150, 500, 300, 24);
    g.fillStyle(0xffffff).fillRoundedRect(-260, -160, 520, 320, 22);
    g.fillStyle(0x0e76a8).fillRoundedRect(-250, -150, 500, 50, 14);
    const titulo = this.add
      .text(0, -130, tarea.label, { fontFamily: 'Arial', fontSize: '22px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5);

    // Tarjeta y título van antes que los botones para no taparlos.
    panel.add([g, titulo]);

    tarea.opciones.forEach((op, i) => {
      const y = -50 + i * 70;
      const btn = this.add
        .rectangle(0, y, 460, 50, 0x0e76a8, 1)
        .setInteractive({ useHandCursor: true })
        .setStrokeStyle(2, 0xf2c14e);
      const txt = this.add.text(0, y, op.texto, { fontFamily: 'Arial', fontSize: '14px', color: '#ffffff', align: 'center', wordWrap: { width: 440 } }).setOrigin(0.5);
      btn.on('pointerover', () => btn.setFillStyle(0x1557b0));
      btn.on('pointerout', () => btn.setFillStyle(0x0e76a8));
      btn.on('pointerdown', () => {
        this.elegirMetodo(tarea, op);
        panel.destroy(true);
        this.modalAbierto = false;
      });
      panel.add([btn, txt]);
    });

    // Cancelar
    const btnCancel = this.add
      .rectangle(0, 130, 200, 40, 0x64748b)
      .setInteractive({ useHandCursor: true });
    const txtCancel = this.add.text(0, 130, 'Cancelar', { fontFamily: 'Arial', fontSize: '14px', color: '#ffffff' }).setOrigin(0.5);
    btnCancel.on('pointerdown', () => {
      panel.destroy(true);
      this.modalAbierto = false;
    });
    panel.add([btnCancel, txtCancel]);
  }

  elegirMetodo(tarea, opcion) {
    tarea.completada = true;
    tarea.metodoElegido = opcion.metodo;

    // Aplicar efectos
    this.litros += opcion.litros;

    // Registrar decisión eficiente (reutilizar o cubeta)
    if (opcion.metodo === 'reutilizar' || opcion.metodo === 'cubeta') {
      this.registrarDecisionEficiente();
      if (opcion.metodo === 'reutilizar') {
        // Diálogo de personaje según la tarea
        if (tarea.id === 'plantas') this.say('Luz', LUZ_LINES.reutilizar);
        else if (tarea.id === 'moto') this.say('Don Efraín', EFRAIN_LINES.cubeta);
      }
    } else {
      this.registrarDecisionIneficiente();
    }

    this.mostrarMensaje(`Elegiste: ${opcion.texto}`, 3000);
    SoundFX.playRepair();
    this.actualizarHUD();

    // Puede ser la última tarea: comprobar victoria en el siguiente tick,
    // cuando el panel de elección ya se destruyó.
    this.time.delayedCall(0, () => this.verificarVictoria());
  }

  // =====================================
  // LAVADORA (atrapar agua 15s)
  // =====================================
  iniciarLavadora() {
    const tarea = this.misiones.find((m) => m.id === 'lavadora');
    if (!tarea || tarea.completada) return;

    this.modalAbierto = true;
    this.mostrarMensaje('¡Atrapa el agua! Mantén [E] para poner la cubeta bajo el desagüe.', 15000);

    let atrapando = false;
    let litrosAtrapados = 0;
    const maxLitros = 20;

    const onKeyDown = (e) => {
      if (e.key === 'e' || e.key === 'E') atrapando = true;
    };
    const onKeyUp = (e) => {
      if (e.key === 'e' || e.key === 'E') atrapando = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const evento = this.time.addEvent({
      delay: 100,
      loop: true,
      callback: () => {
        if (atrapando) {
          litrosAtrapados = Math.min(litrosAtrapados + 0.5, maxLitros);
        }
      },
    });

    this.time.delayedCall(tarea.duracion, () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      evento.remove(false);
      tarea.completada = true;
      this.modalAbierto = false;
      this.mostrarMensaje(`Atrapaste ${Math.round(litrosAtrapados)} L de agua reutilizable.`, 3000);
      SoundFX.playRepair();
      this.actualizarHUD();
      this.verificarVictoria();
    });
  }

  // =====================================
  // TATO
  // =====================================
  crearTato() {
    // Hoja de 4 poses si está disponible; si no, retrato estático.
    const useSheet = this.buildWalkAnimation();
    const key = useSheet ? this.playerSheetKey : 'tato';

    this.playerUsesSheet = useSheet;
    this.stepPhase = 0;
    this.tato = this.physics.add.sprite(230, 370, key, useSheet ? 0 : undefined);

    // Origen en los pies: y es siempre la línea de suelo.
    this.tato.setOrigin(0.5, 1).setDepth(4);
    const source = this.textures.get(key).getSourceImage();
    this.baseScale = PLAYER_HEIGHT / source.height;
    this.tato.setScale(this.baseScale);

    this.tato.setCollideWorldBounds(true);
    this.tato.body.setAllowGravity(false);
    // Cuerpo pequeño en los pies para que el sprite alto no choque con el borde superior.
    this.tato.body.setSize(this.tato.width * 0.5, this.tato.height * 0.22);
    this.tato.body.setOffset(this.tato.width * 0.25, this.tato.height * 0.78);

    this.teclas = this.input.keyboard.addKeys({
      arriba: Phaser.Input.Keyboard.KeyCodes.W,
      abajo: Phaser.Input.Keyboard.KeyCodes.S,
      izquierda: Phaser.Input.Keyboard.KeyCodes.A,
      derecha: Phaser.Input.Keyboard.KeyCodes.D,
      usar: Phaser.Input.Keyboard.KeyCodes.E,
    });
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keyD = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D); // Detector
  }

  /**
   * La hoja trae píxeles transparentes bajo cada pose. Con origen en los pies eso
   * hace flotar al Inspector, así que reempaqueta las 4 poses sobre una misma
   * línea de pies antes de crear la animación (mismo criterio que Level1Scene).
   */
  buildWalkAnimation() {
    const key = 'tato_sheet';
    if (!this.textures.exists(key) || this.failedLoads.has(key)) return false;

    const texture = this.textures.get(key);
    const source = texture.getSourceImage();
    if (!source?.width || !source?.height) return false;

    const frameWidth = Math.floor(source.width / 4);
    if (frameWidth < 16) return false;

    const groundedKey = 'tato_sheet_grounded';
    if (!this.textures.exists(groundedKey)) {
      const measure = document.createElement('canvas');
      measure.width = source.width;
      measure.height = source.height;
      const ctx = measure.getContext('2d', { willReadFrequently: true });
      if (!ctx) return false;
      ctx.drawImage(source, 0, 0);

      const poses = [];
      let cellWidth = 0;
      let cellHeight = 0;

      for (let i = 0; i < 4; i += 1) {
        const { data } = ctx.getImageData(i * frameWidth, 0, frameWidth, source.height);
        let minX = frameWidth;
        let minY = source.height;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < source.height; y += 1) {
          for (let x = 0; x < frameWidth; x += 1) {
            if (data[(y * frameWidth + x) * 4 + 3] <= 8) continue;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
        if (maxY < 0) return false;

        const width = maxX - minX + 1;
        const height = maxY - minY + 1;
        poses.push({ x: i * frameWidth + minX, y: minY, width, height });
        cellWidth = Math.max(cellWidth, width);
        cellHeight = Math.max(cellHeight, height);
      }

      const grounded = this.textures.createCanvas(groundedKey, cellWidth * 4, cellHeight);
      const target = grounded.context;
      target.clearRect(0, 0, cellWidth * 4, cellHeight);
      poses.forEach((pose, i) => {
        target.drawImage(
          source,
          pose.x,
          pose.y,
          pose.width,
          pose.height,
          i * cellWidth + Math.round((cellWidth - pose.width) / 2),
          cellHeight - pose.height,
          pose.width,
          pose.height,
        );
      });
      grounded.refresh();
    }

    const grounded = this.textures.get(groundedKey);
    const groundedSource = grounded.getSourceImage();
    const cellWidth = groundedSource.width / 4;
    const cellHeight = groundedSource.height;

    for (let i = 0; i < 4; i += 1) {
      if (!grounded.has(i)) {
        grounded.add(i, 0, i * cellWidth, 0, cellWidth, cellHeight);
      }
    }

    if (!this.anims.exists('inspector-walk-patio')) {
      this.anims.create({
        key: 'inspector-walk-patio',
        frames: [0, 1, 2, 3].map((frame) => ({ key: groundedKey, frame })),
        frameRate: 10,
        repeat: -1,
      });
    }

    this.playerSheetKey = groundedKey;
    return true;
  }

  playWalk() {
    if (!this.playerUsesSheet) return;
    if (
      !this.tato.anims.isPlaying ||
      this.tato.anims.currentAnim?.key !== 'inspector-walk-patio'
    ) {
      this.tato.play('inspector-walk-patio', true);
    }
  }

  stopWalk() {
    if (!this.tato) return;
    const scale = this.baseScale ?? this.tato.scaleX;
    this.tato.setScale(scale, scale);
    if (!this.playerUsesSheet) return;
    if (this.tato.anims.isPlaying) this.tato.stop();
    this.tato.setFrame(0);
  }

  // =====================================
  // HUD
  // =====================================
  crearHUD() {
    this.add.rectangle(480, 509, 960, 62, 0x12303a).setDepth(9);

    // Slots de inventario (4 herramientas). El resto del estado vive en el HUD
    // de React: no duplicamos texto crudo sobre el canvas.
    this.slots = HERRAMIENTAS_INVENTARIO.map((h, i) =>
      this.add.image(40 + i * 56, 509, h.id).setDisplaySize(38, 38).setDepth(10).setTint(0x000000).setAlpha(0.35)
    );

    this.senalG = this.add.graphics().setDepth(10);

    this.mensaje = this.add.text(480, 12, '', {
      fontFamily: 'Arial',
      fontSize: '16px',
      color: '#ffffff',
      backgroundColor: '#12303a',
      padding: { x: 10, y: 6 },
      wordWrap: { width: 700 },
      align: 'center',
    }).setOrigin(0.5, 0).setDepth(11).setVisible(false);

    this.indicador = this.add.text(0, 0, '', {
      fontFamily: 'Arial',
      fontSize: '14px',
      color: '#12303a',
      backgroundColor: '#f2c14e',
      padding: { x: 6, y: 2 },
    }).setOrigin(0.5, 1).setDepth(11).setVisible(false);
  }

  // =====================================
  // FASES, OBJETIVO Y GUÍA VISUAL
  // =====================================
  tareasCompletadas() {
    return this.misiones.filter((m) => m.completada).length;
  }

  faseActual() {
    const esconditesPendientes = this.escondites?.some((e) => !e.revisado);
    if (esconditesPendientes) return 1;

    const tareasPendientes = this.misiones.filter(
      (m) => ['moto', 'plantas', 'piso', 'lavadora'].includes(m.id) && !m.completada,
    ).length;
    if (tareasPendientes > 0) return 2;

    if (!this.enterrada.arreglada) return 3;

    return 4;
  }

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

  crearGuia() {
    const anillo = this.add.circle(0, 0, 26, 0xf2c14e, 0.12).setStrokeStyle(2, 0xf2c14e, 0.85);
    const flecha = this.add
      .text(0, -18, '▼', {
        fontFamily: 'Arial',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#f2c14e',
        stroke: '#12303a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1);

    this.guia = this.add.container(0, 0, [anillo, flecha]).setDepth(30).setVisible(false);

    this.tweens.add({
      targets: flecha,
      y: -26,
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.tweens.add({
      targets: anillo,
      scale: 1.25,
      alpha: 0.45,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Objetivo activo de la fase actual, para el marcador flotante. */
  objetivoGuia() {
    const fase = this.faseActual();

    if (fase === 1) {
      const pendientes = (this.escondites ?? []).filter((e) => !e.revisado);
      if (pendientes.length === 0) return null;
      return pendientes.reduce((mejor, e) => {
        const d = Phaser.Math.Distance.Between(this.tato.x, this.tato.y, e.x, e.y);
        return !mejor || d < mejor.d ? { ...e, d } : mejor;
      }, null);
    }

    if (fase === 2) {
      const pendiente = this.misiones.find(
        (m) => ['moto', 'plantas', 'piso', 'lavadora'].includes(m.id) && !m.completada,
      );
      if (!pendiente) return null;
      const zona = this.zonas.find((z) => z.label === this.etiquetaTarea(pendiente.id));
      return zona ? { x: zona.x, y: zona.y } : null;
    }

    if (fase === 3) {
      // No delatamos el punto exacto de la fuga enterrada: guiamos a las fugas
      // visibles que falten o al centro del patio si solo queda la oculta.
      const visibles = (this.fugasAudio ?? []).filter((f) => f.activa);
      if (visibles.length > 0) {
        return visibles.reduce((mejor, f) => {
          const d = Phaser.Math.Distance.Between(this.tato.x, this.tato.y, f.x, f.y);
          return !mejor || d < mejor.d ? { ...f, d } : mejor;
        }, null);
      }
      if (this.enterrada.descubierta) {
        return { x: this.enterrada.x, y: this.enterrada.y };
      }
      return { x: 480, y: 340 };
    }

    return { x: 900, y: 240 }; // Medidor
  }

  etiquetaTarea(id) {
    switch (id) {
      case 'moto':
        return 'Lavar la moto';
      case 'plantas':
        return 'Regar las plantas';
      case 'piso':
        return 'Fregar el patio';
      default:
        return 'Atrapar agua';
    }
  }

  actualizarGuia() {
    if (!this.guia) return;
    const objetivo = this.objetivoGuia();
    if (!objetivo) {
      this.guia.setVisible(false);
      return;
    }
    this.guia.setPosition(objetivo.x, objetivo.y - 52).setVisible(true);
  }

  /** Detecta el cambio de fase: aviso de Tato + sincronización del HUD. */
  verificarFase() {
    const fase = this.faseActual();
    if (this.fase === fase) return;

    const primeraVez = this.fase === undefined;
    this.fase = fase;
    this.actualizarGuia();
    this.actualizarHUD();

    if (!primeraVez) {
      const linea = TATO_LINES[`fase${fase}`];
      if (linea) this.say('Tato', linea);
    }
  }

  /** Estado que consume el HUD de React (objetivo, detector y kit). */
  emitirEstado() {
    EventBus.emit('game:state', {
      objetivo: this.objetivoActual(),
      detectorCargas: this.cargasDetector,
      detectorActive: this.detectorActivo,
      piezasKit: { ...this.piezasKit },
      piezasPerdidas: this.piezasPerdidas,
      tareasConReutilizar: this.contarTareasConReutilizar(),
      perdidaDiaria: this.enterrada.arreglada ? 0 : LEVEL2.totalLeakPerDay,
    });
  }

  actualizarHUD() {
    this.emitirEstado();
  }

  mostrarMensaje(texto, ms = 3500) {
    this.mensaje.setText(texto).setVisible(true);
    if (this.timerMsg) this.timerMsg.remove();
    this.timerMsg = this.time.delayedCall(ms, () => this.mensaje.setVisible(false));
  }

  /** Diálogo del panel de React (mismo patrón que Level1Scene). */
  say(speaker, text) {
    if (!text) return;
    if (speaker === 'Tato') SoundFX.playRadio();
    EventBus.emit('game:message', { speaker, text });
  }

  // =====================================
  // ESTRELLAS Y VICTORIA/DERROTA
  // =====================================
  contarTareasConReutilizar() {
    return this.misiones
      .filter((m) => m.id !== 'lavadora' && m.id !== 'medidor' && m.id !== 'excavar')
      .filter((m) => m.metodoElegido === 'reutilizar').length;
  }

  calcularEstrellas() {
    // 1★: fuga enterrada reparada + medidor quieto (verificarVictoria lo llama cuando todo está listo)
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
    // Victoria: fuga enterrada arreglada + tareas completadas + medidor verificado
    const tareasPrincipales = this.misiones.filter((m) => m.id !== 'medidor' && m.id !== 'excavar');
    const todasTareasHechas = tareasPrincipales.every((m) => m.completada);

    if (this.enterrada.arreglada && todasTareasHechas && this.medidorVerificado) {
      this.terminarNivel(true);
    }
  }

  terminarNivel(ganado) {
    if (this.terminado) return;
    this.terminado = true;

    const estrellas = this.calcularEstrellas();

    // Emitir estado al store (React): estrellas y detalles del desempeño.
    EventBus.emit('game:state', {
      perdidaDiaria: LEVEL2.totalLeakPerDay,
      estrellas,
      piezasPerdidas: this.piezasPerdidas,
      tareasConReutilizar: this.contarTareasConReutilizar(),
    });

    // Emitir completado
    EventBus.emit('game:complete');

    if (ganado) {
      this.mostrarMensaje(`¡Patio listo! Gastaste ${this.litros} L. Estrellas: ${estrellas}/3`, 8000);
    }
  }

  /** ¿Alcanzan las tareas pendientes para recuperar cargas del detector? */
  puedeRecuperarCargas() {
    const tareasPendientes = this.misiones.filter(
      (m) => ['moto', 'plantas', 'piso'].includes(m.id) && !m.completada,
    ).length;
    // Cada 2 decisiones eficientes seguidas devuelven 1 carga.
    return this.decisionesEficientesSeguidas + tareasPendientes >= 2;
  }

  // Derrota: recursos agotados y la fuga enterrada todavía sin resolver.
  verificarDerrota() {
    if (this.derrotaEmitida || this.terminado) return;

    const sinKit = (this.piezasKit.abrazadera ?? 0) <= 0 && !this.enterrada.arreglada;
    const sinDetector =
      this.cargasDetector <= 0 &&
      !this.enterrada.descubierta &&
      !this.puedeRecuperarCargas() &&
      !this.inv.has('shovel');

    if (!sinKit && !sinDetector) return;

    this.derrotaEmitida = true;
    this.modalAbierto = true;
    this.tato.setVelocity(0);
    this.indicador.setVisible(false);
    this.say('Tato', TATO_LINES.failed);

    EventBus.emit('game:level2-failed', {
      leaks: 1,
      reason: sinKit ? 'kit' : 'detector',
    });
  }

  // =====================================
  // UPDATE
  // =====================================
  update(time, delta) {
    if (this.modalAbierto) {
      this.tato.setVelocity(0);
      this.stopWalk();
      this.indicador.setVisible(false);
      this.guia?.setVisible(false);
      return;
    }

    // Movimiento
    const v = 200;
    this.tato.setVelocity(0);
    if (this.teclas.arriba.isDown || this.cursors.up.isDown) this.tato.setVelocityY(-v);
    if (this.teclas.abajo.isDown || this.cursors.down.isDown) this.tato.setVelocityY(v);
    if (this.teclas.izquierda.isDown || this.cursors.left.isDown) this.tato.setVelocityX(-v);
    if (this.teclas.derecha.isDown || this.cursors.right.isDown) this.tato.setVelocityX(v);
    this.tato.body.velocity.normalize().scale(v);

    const vx = this.tato.body.velocity.x;
    const vy = this.tato.body.velocity.y;
    const moving = vx !== 0 || vy !== 0;

    // Volcado horizontal al cambiar de dirección
    if (vx < 0) this.tato.setFlipX(true);
    else if (vx > 0) this.tato.setFlipX(false);

    // Balanceo de paso: squash vertical anclado en los pies (nunca despega del suelo)
    const scale = this.baseScale ?? this.tato.scaleX;
    if (moving) {
      this.stepPhase += delta * 0.017;
      this.tato.setScale(scale, scale * (1 + Math.sin(this.stepPhase) * STEP_SQUASH));
      this.playWalk();

      // Pasos: mismo ritmo que el Nivel 1.
      this.stepAccum += delta;
      if (this.stepAccum >= 290) {
        this.stepAccum = 0;
        SoundFX.playStep();
      }
    } else {
      this.stepAccum = 0;
      this.stopWalk();
    }

    this.dibujarManguera();
    this.dibujarSenal();
    this.actualizarGuia();
    this.verificarFase();
    this.actualizarGoteo(delta);

    // Detector con tecla D
    if (Phaser.Input.Keyboard.JustDown(this.keyD)) {
      this.usarDetector();
    }

    // Interacción zona más cercana
    let mejor = null;
    let mejorD = Infinity;
    for (const z of this.zonas) {
      if (!z.activo()) continue;
      const d = z.global ? 0 : Phaser.Math.Distance.Between(this.tato.x, this.tato.y, z.x, z.y);
      if (!z.global && d > z.r) continue;
      const peso = z.global ? (z.pesoGlobal ?? 60) : d - (z.prioridad || 0);
      if (peso < mejorD) {
        mejor = z;
        mejorD = peso;
      }
    }

    if (mejor) {
      this.indicador.setText(`[E] ${mejor.label}`).setPosition(this.tato.x, this.tato.y - PLAYER_HEIGHT - 12).setVisible(true);
      if (Phaser.Input.Keyboard.JustDown(this.teclas.usar)) mejor.usar();
    } else {
      this.indicador.setVisible(false);
    }
  }

  /** Goteo audible de las fugas activas, con volumen según cercanía. */
  actualizarGoteo(delta) {
    this.dripAccum += delta;
    if (this.dripAccum < 850) return;
    this.dripAccum = 0;

    const fugas = (this.fugasAudio ?? []).filter((f) => f.activa);
    if (!this.enterrada.arreglada) {
      fugas.push({ x: this.enterrada.x, y: this.enterrada.y });
    }
    if (fugas.length === 0) return;

    let mejor = Infinity;
    for (const f of fugas) {
      const d = Phaser.Math.Distance.Between(this.tato.x, this.tato.y, f.x, f.y);
      if (d < mejor) mejor = d;
    }
    if (mejor > 320) return;

    SoundFX.playDrip(0.012 + 0.085 * (1 - mejor / 320));
  }

  // Barra "frío y caliente" para detector/pala
  dibujarSenal() {
    this.senalG.clear();
    const puedeBarrer = this.detectorActivo || this.inv.has('shovel');
    if (!puedeBarrer || this.enterrada.descubierta) return;
    const d = Phaser.Math.Distance.Between(this.tato.x, this.tato.y, this.enterrada.x, this.enterrada.y);
    const s = Phaser.Math.Clamp(1 - d / 300, 0, 1);
    this.senalG.fillStyle(0xffffff, 0.2).fillRect(760, 494, 170, 14);
    this.senalG.fillStyle(s > 0.75 ? 0xc0392b : 0xf2c14e, 1).fillRect(760, 494, 170 * s, 14);
  }
}
