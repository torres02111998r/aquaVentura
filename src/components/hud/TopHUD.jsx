import { useEffect, useState } from "react";
import {
  ClipboardList,
  Clock,
  Droplet,
  Gauge,
  Receipt,
  Star,
  Waves,
} from "lucide-react";
import { EventBus } from "../../game/EventBus";
import { useGameStore } from "../../store/useGameStore";
import useLevel4Hud from "../../hooks/useLevel4Hud";
import useLevel3Hud from "../../hooks/useLevel3Hud";

const formatPesos = (valor) =>
  `$${Math.round(valor).toLocaleString("es-CO")}`;

function MeterBlock({ icon: Icon, label, children }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl bg-white/10 px-2.5 py-1.5">
      <Icon
        className="size-4 shrink-0 text-av-cyan"
        aria-hidden="true"
      />
      <div className="min-w-0 leading-tight">
        <p className="m-0 text-[0.55rem] font-semibold tracking-[0.16em] text-white/65 uppercase">
          {label}
        </p>
        {children}
      </div>
    </div>
  );
}

export default function TopHUD() {
  const tanque = useGameStore((state) => state.tanque);
  const factura = useGameStore((state) => state.factura);
  const caudalRio = useGameStore((state) => state.caudalRio);
  const missionText = useGameStore((state) => state.missionText);
  const nivelActual = useGameStore((state) => state.nivelActual);

  const estrellas = useGameStore(
    (state) => state.estrellasPorNivel[state.nivelActual - 1]
  );

  const [exitOpen, setExitOpen] = useState(false);

  // Obtener los datos de los niveles
  const datosNivel3 = useLevel3Hud();
  const datosNivel4 = useLevel4Hud();

  // Identificar el nivel que se está jugando
  const esNivel3 = nivelActual === 3;
  const esNivel4 = nivelActual === 4;

  // Evitar que se mezclen los datos de otros niveles
  const level3Hud = esNivel3 ? datosNivel3 : null;
  const level4Hud = esNivel4 ? datosNivel4 : null;

  const estrellasActuales = level3Hud?.estrellas ?? estrellas ?? 0;

  const caudal = level4Hud?.river ?? caudalRio;

  const objetivo = esNivel3
    ? level3Hud?.objetivo ?? "Llega al corte con agua para lo esencial"
    : esNivel4
      ? level4Hud?.objective ??
        level4Hud?.missionText ??
        "Completa las misiones del barrio"
      : missionText;

  // Estados del ritmo del nivel 4
  const PACE = {
    waiting: {
      text: "Esperando",
      color: "text-white/70",
    },
    deciding: {
      text: `Decide en ${level4Hud?.decisionSecondsLeft ?? 0}s`,
      color: "text-av-yellow",
    },
    critical: {
      text: "Crítico",
      color: "text-red-300",
    },
    normal: {
      text: "Normal",
      color: "text-emerald-300",
    },
  };

  const pace = PACE[level4Hud?.pace] ?? PACE.waiting;

  // Cerrar la confirmación con Escape
  useEffect(() => {
    if (!exitOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setExitOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [exitOpen]);

  // Cerrar la confirmación al cambiar de nivel
  useEffect(() => {
    setExitOpen(false);
  }, [nivelActual]);

  // Regresar al mapa
  const confirmExit = () => {
    setExitOpen(false);
    EventBus.emit("game:exit");
  };

  return (
    <>
      <header
        className={`grid w-full shrink-0 grid-cols-2 items-stretch gap-2 bg-[#1557B0] px-3 py-2 text-white shadow-[0_6px_18px_rgba(0,20,60,0.35)] ${
          esNivel4
            ? "sm:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]"
            : esNivel3
              ? "sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto_auto_auto]"
              : "sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]"
        }`}
      >
        {/* TANQUE: niveles 1, 2 y 3 */}
        {!esNivel4 && (
          <MeterBlock icon={Droplet} label="Tanque">
            <p className="m-0 font-display text-sm whitespace-nowrap">
              {esNivel3
                ? `${level3Hud?.agua ?? 0} / ${level3Hud?.capacidad ?? 100}`
                : tanque}{" "}
              L
            </p>
          </MeterBlock>
        )}

        {/* OBJETIVO O MISIÓN */}
        <div className="order-first col-span-2 flex min-w-0 items-center justify-center gap-2 rounded-xl bg-white/10 px-2.5 py-1.5 sm:order-none sm:col-span-1">
          <ClipboardList
            className="size-4 shrink-0 text-av-yellow"
            aria-hidden="true"
          />

          <div className="min-w-0 text-center leading-tight">
            <p className="m-0 text-[0.55rem] font-semibold tracking-[0.16em] text-white/65 uppercase">
              {esNivel4
                ? `Misión ${level4Hud?.missionIndex ?? 1} de 5`
                : "Objetivo"}
            </p>

            <p
              className={`m-0 font-body text-[0.78rem] font-semibold ${
                esNivel4 ? "line-clamp-2" : "truncate"
              }`}
            >
              {objetivo}
            </p>
          </div>
        </div>

        {/* INDICADORES EXCLUSIVOS DEL NIVEL 4 */}
        {esNivel4 && (
          <>
            <MeterBlock icon={Clock} label="Hora">
              <p
                className={`m-0 font-display text-sm whitespace-nowrap ${
                  level4Hud?.alert
                    ? "animate-pulse text-red-400"
                    : ""
                }`}
              >
                {level4Hud?.clock ?? "--:--"} / 12:00
              </p>
            </MeterBlock>

            <MeterBlock icon={Gauge} label="Ritmo">
              <p
                className={`m-0 font-display text-sm whitespace-nowrap ${pace.color}`}
              >
                {pace.text}
              </p>
            </MeterBlock>
          </>
        )}

        {/* INDICADORES EXCLUSIVOS DEL NIVEL 3 */}
        {esNivel3 && (
          <>
            <MeterBlock icon={Droplet} label="Reutilizable">
              <p className="m-0 font-display text-sm whitespace-nowrap">
                {level3Hud?.reutilizable ?? 0} L
              </p>
            </MeterBlock>

            <MeterBlock icon={Clock} label="Hora">
              <p className="m-0 font-display text-sm whitespace-nowrap">
                {level3Hud?.hora ?? "1:00 PM"}
              </p>
            </MeterBlock>
          </>
        )}

        {/* FACTURA Y ESTRELLAS: niveles 1, 2 y 3 */}
        {!esNivel4 && (
          <MeterBlock icon={Receipt} label="Factura">
            <div className="flex items-center gap-1.5">
              <p className="m-0 font-display text-sm whitespace-nowrap">
                {formatPesos(
                  esNivel3
                    ? level3Hud?.factura ?? 45000
                    : factura
                )}
              </p>

              <span
                className="flex items-center gap-0.5"
                aria-label={`${estrellasActuales} de 3 estrellas`}
              >
                {[0, 1, 2].map((i) => (
                  <Star
                    key={i}
                    className={
                      i < estrellasActuales
                        ? "size-3 fill-av-yellow text-av-yellow"
                        : "size-3 text-white/35"
                    }
                    aria-hidden="true"
                  />
                ))}
              </span>
            </div>
          </MeterBlock>
        )}

        {/* CAUDAL DEL RÍO: todos los niveles */}
        <MeterBlock icon={Waves} label="Caudal del río">
          <div className="flex items-center gap-1.5">
            <p className="m-0 font-display text-sm whitespace-nowrap">
              {caudal}%
            </p>

            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/25">
              <span
                className="block h-full rounded-full bg-av-cyan transition-[width] duration-300"
                style={{
                  width: `${Math.min(Math.max(caudal, 0), 100)}%`,
                }}
              />
            </span>
          </div>
        </MeterBlock>

        {/* BOTÓN PARA REGRESAR AL MAPA */}
        <button
          type="button"
          className="inline-flex cursor-pointer items-center justify-center justify-self-end rounded-xl bg-white/10 px-2.5 py-1.5 font-body text-[0.72rem] font-semibold whitespace-nowrap text-white transition-colors hover:bg-white/20 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-av-yellow"
          onClick={() => setExitOpen(true)}
          title="Salir al mapa"
        >
          ← Mapa
        </button>
      </header>

      {/* CONFIRMACIÓN PARA SALIR */}
      {exitOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#03142b]/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-to-map-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl">
            <h2
              id="exit-to-map-title"
              className="m-0 font-display text-[0.95rem] text-av-blue-deep uppercase"
            >
              Salir al mapa
            </h2>

            <p className="mt-1 mb-0 font-body text-sm leading-snug text-av-blue-deep/80">
              ¿Seguro que deseas salir al mapa? Perderás el avance
              actual del nivel.
            </p>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="cursor-pointer rounded-full px-4 py-2 font-body text-[0.78rem] font-semibold text-av-blue-deep shadow-[inset_0_0_0_2px_rgba(21,87,176,0.35)] transition-colors hover:bg-av-blue/10 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-av-yellow"
                onClick={() => setExitOpen(false)}
              >
                Cancelar
              </button>

              <button
                type="button"
                className="cursor-pointer rounded-full bg-[#1557B0] px-4 py-2 font-body text-[0.78rem] font-bold text-av-yellow transition-[filter] hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-av-yellow"
                onClick={confirmExit}
              >
                Salir al mapa
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}