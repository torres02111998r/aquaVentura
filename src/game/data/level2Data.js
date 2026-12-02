/**
 * Level 2 data: "El Patio" (GDD section 5.3).
 *
 * Escenario: patio trasero con tareas de riego, lavado y fregado.
 * Fuga oculta enterrada: 60 L/día (~1.800 L/mes).
 * Pieza correcta: abrazadera.
 */

export const LEVEL2 = {
  id: 2,
  name: 'El Patio',
  missionText: 'Encuentra la fuga que no se ve',
  world: { width: 960, height: 540, floorY: 476 },
  /** Fuga enterrada: 60 L/día. */
  totalLeakPerDay: 60,
  /** Pérdida real para la estimación. */
  estimacionReal: 60,
  /** Meta 2ª estrella: reutilizar agua en ≥2 de 3 tareas. */
  metaReutilizacion: 2,
  /** Margen de error para 3ª estrella (±15%). */
  margenEstimacion: 0.15,
  /** Cargas iniciales del detector. */
  detectorCharges: 3,
  /** Piezas del kit para este nivel (solo abrazadera para la fuga enterrada). */
  kitPieces: [{ id: 'abrazadera', name: 'Abrazadera' }],
};

/** Misiones del patio: 3 tareas con elección de método + atrapar agua lavadora + medidor + excavar. */
export const MISIONES = [
  {
    id: 'moto',
    label: 'Lavar la moto de Don Efraín',
    opciones: [
      { metodo: 'manguera', litros: 60, factura: 6, rio: -1, texto: 'Manguera: −60 L tanque / +6 factura / río baja' },
      { metodo: 'cubeta', litros: 15, factura: 2, rio: 0, texto: 'Cubeta: −15 L / +2 factura / río casi igual' },
      { metodo: 'reutilizar', litros: 0, factura: 0, rio: 1, texto: 'Agua reutilizada: 0 L / 0 factura / río sube un poco' },
    ],
  },
  {
    id: 'plantas',
    label: 'Regar las plantas de Luz',
    opciones: [
      { metodo: 'manguera', litros: 40, factura: 4, rio: -1, texto: 'Manguera: −40 L tanque / +4 factura / río baja' },
      { metodo: 'cubeta', litros: 10, factura: 1, rio: 0, texto: 'Cubeta: −10 L / +1 factura / río casi igual' },
      { metodo: 'reutilizar', litros: 0, factura: 0, rio: 1, texto: 'Agua reutilizada: 0 L / 0 factura / río sube un poco' },
    ],
  },
  {
    id: 'piso',
    label: 'Fregar el patio',
    opciones: [
      { metodo: 'manguera', litros: 50, factura: 5, rio: -1, texto: 'Manguera: −50 L tanque / +5 factura / río baja' },
      { metodo: 'cubeta', litros: 12, factura: 1, rio: 0, texto: 'Cubeta: −12 L / +1 factura / río casi igual' },
      { metodo: 'reutilizar', litros: 0, factura: 0, rio: 1, texto: 'Agua reutilizada: 0 L / 0 factura / río sube un poco' },
    ],
  },
  {
    id: 'lavadora',
    label: 'Atrapar agua de la lavadora (15 s)',
    duracion: 15000,
  },
  {
    id: 'medidor',
    label: 'Prueba del medidor',
  },
  {
    id: 'excavar',
    label: 'Excavar y reparar la fuga enterrada',
  },
];

/** Fugas visibles (pared y unión) — se reparan con herramientas, no consumen kit. */
export const FUGAS_VISIBLES = [
  {
    id: 'fuga-pared',
    x: 880,
    y: 262,
    herramienta: 'key',
    label: 'Fuga de la pared',
    hint: 'Esa herramienta no encaja. La tuerca de la pared pide una llave plana.',
  },
  {
    id: 'fuga-union',
    x: 300,
    y: 420,
    herramienta: 'key1',
    label: 'Fuga de la unión',
    hint: 'No sirve. La unión es una pieza redonda: necesitas la llave de tubo.',
  },
];

/** Fuga enterrada — única que consume kit (abrazadera). */
export const FUGA_ENTERRADA = {
  id: 'fuga-enterrada',
  label: 'Tubería enterrada',
  perdidaDia: 60,
  piezaCorrecta: 'abrazadera',
  hint: 'Esa no. Para ajustar la abrazadera de la tubería necesitas la llave adecuada.',
};

/** Líneas de Tato exclusivas del Nivel 2. */
export const TATO_LINES = {
  intro: 'Patio de la casa Ortiz. Tres tareas, una fuga oculta. Elige bien cómo gastas el agua.',
  estimate: 'Antes de tocar nada, dime cuánta agua crees que se pierde acá en un día.',
  afterEstimate: 'Bien. Ahora elige cómo haces cada tarea: manguera, cubeta o agua reutilizada.',
  tapsClosed: 'Bien. Ahora el medidor debería frenar si no hay fugas visibles.',
  meterStill: 'Con todo cerrado no debería moverse. Usa el detector para barrer el suelo.',
  wrongPiece: 'Esa pieza no va ahí. La tubería enterrada pide abrazadera.',
  allRepaired: '¡Fuga enterrada sellada! El medidor se detuvo.',
  goMeter: 'Todo listo. Vuelve al medidor y confirma que la aguja está quieta.',
  failed: 'Se agotaron las herramientas y aún queda la fuga enterrada sin reparar. Misión incompleta.',
  detectorRecovered: '¡Buena decisión! El detector recupera una carga.',
  fase1: 'Paso 1: busca bajo los árboles y arbustos. Ahí escondí las herramientas.',
  fase2: 'Paso 2: completa las tareas del patio y atrapa el agua de la lavadora.',
  fase3: 'Paso 3: usa el detector con [D] y la pala donde la señal sea más fuerte.',
  fase4: 'Paso 4: revisa el medidor. Si la aguja está quieta, el patio quedó listo.',
};

/** Líneas de Luz (plantas). */
export const LUZ_LINES = {
  intro: 'Mis plantas necesitan agua, pero no quiero desperdiciar ni una gota.',
  reutilizar: '¡Perfecto! El agua de la lavadora sirve de maravilla para regar.',
};

/** Líneas de Don Efraín (moto). */
export const EFRAIN_LINES = {
  intro: 'La moto está hecha un desastre. ¿Me echas una mano?',
  cubeta: 'Con cubeta queda igual de limpia y gasto mucha menos agua. ¡Bien pensado!',
};

/** Herramientas de inventario (llaves, pala) — no son piezas de kit. */
export const HERRAMIENTAS_INVENTARIO = [
  { id: 'key', name: 'Llave plana', path: '/assets/tol/key.png' },
  { id: 'key1', name: 'Llave de tubo', path: '/assets/tol/key2.png' },
  { id: 'pliers', name: 'Alicate', path: '/assets/tol/pliers.png' },
  { id: 'shovel', name: 'Pala', path: '/assets/tol/shovel.png' },
];
