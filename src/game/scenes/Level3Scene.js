import Phaser from 'phaser';
import { EventBus } from '../EventBus';
import { useGameStore } from '../../store/useGameStore';

export default class Level3Scene extends Phaser.Scene {

    constructor() {
        super('Level3Scene');
    }

    preload() {
        this.load.audio('fondo3', '/assets/level3/sounds/fondo.mp3');
        this.load.audio('agua3', '/assets/level3/sounds/agua.mp3');
        this.load.audio('alerta3', '/assets/level3/sounds/alerta.mp3');
        this.load.audio('detector3', '/assets/level3/sounds/detector.mp3');
        this.load.audio('exito3', '/assets/level3/sounds/exito.mp3');
        this.load.audio('goteo3', '/assets/level3/sounds/goteo.mp3');
        this.load.audio('timbre3', '/assets/level3/sounds/timbre.mp3');
        this.load.audio('victoria3', '/assets/level3/sounds/victoria.mp3');

        this.load.image('vecino3', '/assets/level3/vecino.png');
        this.load.image('casa', '/assets/level3/casa.jpeg');
        this.load.image('inspector3', '/assets/level3/Inspector.png');

        this.load.spritesheet(
            'inspector3_walk',
            '/assets/level3/inspector_sheet.png',
            {
                frameWidth: 480,
                frameHeight: 724
            }
        );
    }

    reproducirSonido(key, volume = 0.4, loop = false) {
        if (!this.cache.audio.exists(key)) return;
        // Reutiliza cada sonido para evitar superposiciones al pulsar E.
        let audio = this.sonidos3.get(key);
        if (!audio) {
            audio = this.sound.add(key, { volume, loop });
            this.sonidos3.set(key, audio);
        }
        if (!audio.isPlaying) audio.play();
    }

    detenerGoteo() {
        this.sonidos3?.get('goteo3')?.stop();
    }

    iniciarMusicaFondo() {
        this.reproducirSonido('fondo3', 0.12, true);
    }

    detenerDetector() {
        this.sonidos3?.get('detector3')?.stop();
    }

    limpiarSonidos() {
        this.sound.off('unlocked', this.iniciarMusicaFondo, this);
        this.sonidos3?.forEach(audio => {
            audio.stop();
            audio.destroy();
        });
        this.sonidos3?.clear();
    }

    create() {
        this.sonidos3 = new Map();

        // Estado del nivel
        this.aguaAlmacenada = 0;
        this.aguaReutilizable = 0;
        this.aguaRecuperada = 0;
        this.aguaCompartida = 0;
        this.aguaUsada = 0;
        this.aguaInicialNoche = 0;
        this.reservaLimpiaCorte = 0;
        this.aguaGrisUsada = 0;
        this.resultadoGuardado = false;
        this.tareasHechas = new Set();
        this.panelExtra = null;
        this.noche = false;
        this.kitAbierto = false;
        this.capacidadTanque = 100;
        this.aguaDesperdiciada = 0;

        this.hora = 13;
        this.minutos = 0;
        this.hayAgua = true;

        // Estado de la fuga
        this.fugaActiva = false;
        this.fugaDetectada = false;
        this.fugaReparada = false;

        // Recursos
        this.cargasDetector = 3;
        this.piezasKit = 7;

        // Ubicación de la ducha
        this.duchaX = 480;
        this.duchaY = 280;

        this.crearEscenario();
        this.crearInspector();
        this.crearMedidor();
        this.crearMensaje();
        this.crearActividades();
        this.conectarEventos();
        if (this.sound.locked) {
            this.sound.once('unlocked', this.iniciarMusicaFondo, this);
        } else {
            this.iniciarMusicaFondo();
        }

        this.actualizarHud();
        this.iniciarReloj();

        this.hablar(
            'Tato',
            'El agua se cortará a las 6 PM. Llena el tanque y prepárate para la noche.'
        );

        this.kitAbierto = false;
    }

    // =====================================
    // ESCENARIO
    // =====================================

    crearEscenario() {

        this.casa = this.add.image(480, 270, 'casa')
            .setDisplaySize(960, 540);

        this.iluminacion = this.add.rectangle(
            480, 270, 960, 540,
            0xffa500, 0
        ).setDepth(5);
    }

    crearInspector() {

        this.inspector = this.add.sprite(
            150, 450, 'inspector3'
        )
            .setOrigin(0.5, 1)
            .setDisplaySize(155, 235)
            .setDepth(3);

        this.cursors = this.input.keyboard.createCursorKeys();
        this.keyE = this.input.keyboard.addKey('E');
        this.keyR = this.input.keyboard.addKey('R');
        this.keyD = this.input.keyboard.addKey('D');

        if (!this.anims.exists('caminar3')) {

            this.anims.create({
                key: 'caminar3',
                frames: this.anims.generateFrameNumbers(
                    'inspector3_walk',
                    { start: 1, end: 3 }
                ),
                frameRate: 8,
                repeat: -1
            });
        }
    }

    crearMensaje() {

        this.mensaje = this.add.text(
            480,
            30,
            '',
            {
                fontSize: '18px',
                color: '#ffffff',
                backgroundColor: '#174b70',
                padding: { x: 12, y: 8 }
            }
        )
            .setOrigin(0.5)
            .setDepth(10)
            .setVisible(false);
    }

    hablar(speaker, text) {

        EventBus.emit('game:message', {
            speaker,
            text
        });
    }

    // =====================================
    // MEDIDOR DE AGUA
    // =====================================

    crearMedidor() {

        this.add.circle(
            900, 80, 30, 0xffffff
        )
            .setStrokeStyle(4, 0x174b70)
            .setDepth(6);

        this.aguja = this.add.rectangle(
            900, 80, 3, 22, 0xdc2626
        )
            .setOrigin(0.5, 1)
            .setDepth(7);

        this.add.circle(
            900, 80, 4, 0x174b70
        ).setDepth(8);

        this.add.text(
            900, 120, 'Medidor',
            {
                fontSize: '14px',
                color: '#ffffff',
                backgroundColor: '#174b70'
            }
        )
            .setOrigin(0.5)
            .setDepth(6);
    }

    // =====================================
    // HUD
    // =====================================

    obtenerObjetivo() {

        if (!this.hayAgua) {
            return 'Utiliza el agua almacenada para sobrevivir la noche';
        }

        if (this.fugaActiva && !this.fugaDetectada) {
            return 'Utiliza el detector para localizar la fuga';
        }

        if (this.fugaActiva && this.fugaDetectada) {
            return 'Repara la fuga de la ducha';
        }

        return 'Llega al corte con agua para lo esencial';
    }

    calcularEstrellas() {
        const preparacion = this.hayAgua
            ? this.aguaAlmacenada >= 35 && this.aguaAlmacenada + this.aguaReutilizable >= 60
            : this.reservaLimpiaCorte >= 35 && this.aguaInicialNoche >= 60;
        const ahorro = this.fugaReparada && this.aguaRecuperada >= 30;
        const nocheCompleta = ['alimentos','higiene','sanitario','limpieza'].every(id => this.tareasHechas.has(id)) && this.aguaGrisUsada >= 25;
        return Number(preparacion) + Number(ahorro) + Number(nocheCompleta);
    }

    actualizarHud() {
        this.actualizarIndicadores();

        if (this.textoGris) this.textoGris.setText(`Agua reutilizable: ${this.aguaReutilizable} L`);
        EventBus.emit('level3:hud', {
            agua: this.aguaAlmacenada,
            capacidad: this.capacidadTanque,
            hora: `${this.hora - 12}:${String(this.minutos).padStart(2, '0')} PM`,
            objetivo: this.obtenerObjetivo(),
            detectorCharges: this.cargasDetector,
            kitTotal: this.piezasKit,
            aguaDesperdiciada: this.aguaDesperdiciada,
            reutilizable: this.aguaReutilizable,
            factura: 45000 + this.aguaDesperdiciada * 10,
            estrellas: this.calcularEstrellas()
        });
    }

    // =====================================
    // RELOJ
    // =====================================

    iniciarReloj() {

        this.reloj = this.time.addEvent({

            delay: 400,
            loop: true,

            callback: () => {

                this.minutos++;

                if (this.minutos === 60) {
                    this.minutos = 0;
                    this.hora++;
                }

                // Fuga a las 3 PM
                if (this.hora === 15 && this.minutos === 0) {
                    this.activarFuga();
                }

                // Corte a las 6 PM
                if (this.hora === 16 && this.minutos === 0) this.pedirVecino();
                if (this.hora === 18) {
                    this.reloj.remove(false);
                    this.cortarAgua();
                    return;
                }

                this.actualizarHud();
            }
        });
    }

    // =====================================
    // FUGA DE AGUA
    // =====================================

    activarFuga() {

        this.fugaActiva = true;
        this.reproducirSonido('alerta3', 0.35);
        this.reproducirSonido('goteo3', 0.18, true);

        this.iluminacion
            .setFillStyle(0xffa500)
            .setAlpha(0.18);

        this.hablar(
            'Tato',
            '¡Mira el medidor! La aguja gira demasiado rápido. Usa el detector para encontrar la fuga.'
        );

        // Registrar agua desperdiciada
        this.eventoFuga = this.time.addEvent({

            delay: 2000,
            loop: true,

            callback: () => {

                if (!this.fugaActiva || !this.hayAgua) {
                    return;
                }

                this.aguaDesperdiciada += 1;

                if (this.fugaDetectada) {
                    this.crearGota();
                }

                this.actualizarHud();
            }
        });

        this.actualizarHud();
    }

    crearGota() {

        const gota = this.add.circle(
            this.duchaX + Phaser.Math.Between(-10, 10),
            this.duchaY,
            5,
            0x38bdf8
        ).setDepth(4);

        this.tweens.add({
            targets: gota,
            y: this.duchaY + 70,
            alpha: 0,
            duration: 700,
            onComplete: () => gota.destroy()
        });
    }

    // =====================================
    // DETECTOR
    // =====================================

    conectarEventos() {

        this.onDetectorRequest = () => {
            if (!this.kitAbierto) {
                this.usarDetector();
            }
        };
    
        this.onRepairRequest = () => {
            this.abrirKit();
        };
    
        EventBus.on(
            'game:detector-request',
            this.onDetectorRequest
        );
    
        EventBus.on(
            'level3:repair-request',
            this.onRepairRequest
        );
    
        const limpiarEventos = () => {
            this.limpiarSonidos();
    
            EventBus.off(
                'game:detector-request',
                this.onDetectorRequest
            );
    
            EventBus.off(
                'level3:repair-request',
                this.onRepairRequest
            );
    
            EventBus.emit('level3:hud-end');
            EventBus.emit('level3:neighbor', false);
        };
    
        this.events.once('shutdown', limpiarEventos);
        this.events.once('destroy', limpiarEventos);
    }
    usarDetector() {

        if (!this.hayAgua) {
            this.hablar('Tato', 'El suministro ya fue cortado.');
            return;
        }

        if (!this.fugaActiva) {
            this.hablar('Tato', 'No se registran fugas activas.');
            return;
        }

        if (this.fugaDetectada) {
            this.hablar('Tato', 'Ya encontramos la fuga. Debes repararla.');
            return;
        }

        if (this.cargasDetector <= 0) {
            this.hablar('Tato', 'No quedan cargas en el detector.');
            return;
        }

        const distancia = Math.abs(
            this.inspector.x - this.duchaX
        );

        if (distancia > 110) {

            this.hablar(
                'Tato',
                'Acércate al baño para utilizar el detector.'
            );

            return;
        }

        this.reproducirSonido('detector3', 0.4);
        this.cargasDetector--;
        this.fugaDetectada = true;

        this.marcaFuga = this.add.circle(
            this.duchaX,
            this.duchaY,
            30,
            0xff3333,
            0.2
        )
            .setStrokeStyle(3, 0xff3333)
            .setDepth(6);

        this.tweens.add({
            targets: this.marcaFuga,
            scale: 1.2,
            duration: 500,
            yoyo: true,
            repeat: -1
        });

        this.crearGota();

        this.hablar(
            'Tato',
            '¡Encontramos la fuga! Presiona R cerca de la ducha para repararla.'
        );

        this.actualizarHud();
    }

    // =====================================
    // REPARACIÓN
    // =====================================

    abrirKit() {
        if (this.panelExtra || this.kitAbierto) return;
        if (!this.hayAgua || !this.fugaActiva) return this.hablar('Tato', 'No hay fugas activas.');
        if (!this.fugaDetectada) return this.hablar('Tato', 'Primero utiliza el detector.');
        if (Math.abs(this.inspector.x - this.duchaX) > 110) return this.hablar('Tato', 'Acércate a la ducha.');
        if (this.piezasKit <= 0) return this.hablar('Tato', 'No tienes piezas disponibles.');
        this.kitAbierto = true;
        this.panelKit = this.crearPanel('Kit de reparación', 'Elige la pieza para sujetar la unión de la manguera.');
        ['Empaque', 'Flotador', 'Cinta', 'Abrazadera'].forEach((nombre, i) => {
            this.botonPanel(this.panelKit, i % 2 ? 125 : -125, -25 + Math.floor(i / 2) * 65, 230, nombre, () => {
                this.cerrarKit();
                if (nombre === 'Abrazadera') this.repararFuga();
                else {
                    this.piezasKit--;
                    this.hablar('Tato', 'Esa pieza no sujeta la unión de la manguera.');
                    this.actualizarHud();
                }
            });
        });
        this.botonPanel(this.panelKit, 0, 125, 180, 'Cancelar', () => this.cerrarKit(), 0x64748b);
    }

    cerrarKit() {
        if (this.panelKit) this.panelKit.destroy(true);
        this.panelKit = null;
        this.kitAbierto = false;
    }

    crearPanel(titulo, subtitulo) {
        const c = this.add.container(480, 270).setDepth(40);
        const fondo = this.add.rectangle(0, 0, 960, 540, 0x03142b, .75).setInteractive();
        const g = this.add.graphics();
        g.fillStyle(0x03142b, .3).fillRoundedRect(-283, -202, 566, 416, 24);
        g.fillStyle(0xffffff).fillRoundedRect(-290, -210, 580, 420, 22);
        g.fillStyle(0x0e76a8).fillRoundedRect(-275, -195, 550, 65, 14);
        const t = this.add.text(0, -163, titulo, {fontFamily:'Arial',fontSize:'25px',fontStyle:'bold',color:'#ffffff'}).setOrigin(.5);
        const sub = this.add.text(0, -102, subtitulo, {fontFamily:'Arial',fontSize:'17px',color:'#174b70',align:'center',wordWrap:{width:510}}).setOrigin(.5);
        c.add([fondo,g,t,sub]);
        return c;
    }

    botonPanel(c, x, y, ancho, texto, accion, color=0x0e76a8) {
        const g = this.add.graphics();
        g.fillStyle(color).fillRoundedRect(x-ancho/2,y-24,ancho,48,12);
        const hit = this.add.rectangle(x,y,ancho,48,0xffffff,0).setInteractive({useHandCursor:true});
        const t = this.add.text(x,y,texto,{fontFamily:'Arial',fontSize:'16px',fontStyle:'bold',color:color===0xfacc15?'#12345b':'#ffffff'}).setOrigin(.5);
        hit.on('pointerover',()=>g.setAlpha(.8));
        hit.on('pointerout',()=>g.setAlpha(1));
        hit.on('pointerdown',accion);
        c.add([g,t,hit]);
    }

    cerrarExtra() {
        this.sonidos3?.get('timbre3')?.stop();
        EventBus.emit('level3:neighbor', false);
        if (this.panelExtra) this.panelExtra.destroy(true);
        this.panelExtra = null;
    }

    crearActividades() {
        this.indicadores = {};
        const zonas = [
            ['cocina',155,'Cocina','♨','E'],
            ['ducha',480,'Ducha','♧','D / R'],
            ['tanque',680,'Tanque','▤','E'],
            ['lavadora',820,'Lavadora','◎','E']
        ];
        zonas.forEach(([id,x,nombre,simbolo,tecla])=>{
            const c = this.add.container(x,470).setDepth(6);
            const g = this.add.graphics();
            const icono = this.add.text(0,-45,simbolo,{fontFamily:'Arial',fontSize:'25px',color:'#ffffff'}).setOrigin(.5);
            const label = this.add.text(0,-9,nombre,{fontFamily:'Arial',fontSize:'15px',fontStyle:'bold',color:'#ffffff'}).setOrigin(.5);
            const key = this.add.text(0,14,tecla,{fontFamily:'Arial',fontSize:'13px',fontStyle:'bold',color:'#12345b'}).setOrigin(.5);
            c.add([g,icono,label,key]);
            this.indicadores[id]={g,icono,simbolo};
        });
        this.actualizarIndicadores();
    }

    actualizarIndicadores() {
        if(!this.indicadores) return;
        Object.entries(this.indicadores).forEach(([id,{g,icono,simbolo}])=>{
            const listo = id==='tanque' ? this.aguaAlmacenada>=this.capacidadTanque : id==='ducha' ? this.fugaReparada : this.tareasHechas.has(id);
            g.clear();
            g.fillStyle(0xffffff).fillCircle(0,-45,25);
            g.fillStyle(listo?0x16835e:0x07547d).fillCircle(0,-45,22);
            g.fillStyle(0xffffff).fillRoundedRect(-52,-23,104,29,14);
            g.fillStyle(listo?0x16835e:0x07547d).fillRoundedRect(-50,-21,100,25,12);
            g.fillStyle(0xfacc15).fillRoundedRect(-24,5,48,19,9);
            icono.setText(listo?'✓':simbolo);
        });
    }

    actividadAhorro(id) {
        if (this.tareasHechas.has(id)) return;
        const cocina = id === 'cocina';
        this.panelExtra = this.crearPanel(cocina ? 'Ahorro en la cocina' : 'Agua de la lavadora', cocina ? '¿Cómo lavarías las verduras?' : '¿Qué haces con el agua del último enjuague?');
        this.botonPanel(this.panelExtra,0,-15,490,cocina?'Usar un recipiente':'Recoger el agua para limpiar',()=>{
            this.tareasHechas.add(id);
            const litros = cocina ? 10 : 20;
            this.aguaReutilizable += litros;
            this.aguaRecuperada += litros;
            this.reproducirSonido('exito3', 0.45);
            this.cerrarExtra();
            this.actualizarHud();
            this.hablar('Tato', `¡Bien! Recuperaste ${litros} L para usos no potables.`);
        });
        this.botonPanel(this.panelExtra,0,50,490,cocina?'Dejar el grifo abierto':'Desechar toda el agua',()=>{
            this.tareasHechas.add(id);
            this.cerrarExtra();
            this.actualizarHud();
            this.hablar('Tato','Perdiste una oportunidad de reutilizar agua.');
        },0x64748b);
        this.botonPanel(this.panelExtra,0,125,180,'Volver',()=>this.cerrarExtra(),0x64748b);
    }

    pedirVecino() {
        this.cerrarKit();
        this.cerrarExtra();
        this.reproducirSonido('timbre3', 0.4);
        this.hablar('Tato', '¡Un vecino necesita ayuda! Tiene poca agua almacenada. ¿Quieres compartirle una parte?');
        EventBus.emit('level3:neighbor', true);
        const c = this.add.container(480, 270).setDepth(40);
        this.panelExtra = c;
        const fondo = this.add.rectangle(0, 0, 960, 540, 0x03142b, .32).setInteractive();
        const g = this.add.graphics();
        g.fillStyle(0x03142b,.3).fillRoundedRect(-302,-146,604,306,26);
        g.fillStyle(0xffffff).fillRoundedRect(-305,-155,610,310,26);
        g.fillStyle(0x91d5f6).fillRoundedRect(-298,-148,596,296,21);
        g.fillStyle(0x06466b).fillRoundedRect(-45,-133,320,36,18);
        g.fillStyle(0xffffff).fillRoundedRect(-75,-90,350,139,20);
        const vecino = this.add.image(-185,-5,'vecino3').setDisplaySize(205,141);
        const titulo = this.add.text(115,-115,'EL VECINO PIDE AYUDA',{fontFamily:'Arial',fontSize:'17px',fontStyle:'bold',color:'#ffffff'}).setOrigin(.5);
        const texto = this.add.text(
            100,
            -23,
            `¡Hola, vecino!
        
        No alcancé a almacenar suficiente agua para esta noche.
        
        ¿Podrías compartir conmigo 20 litros?`,
            {
                fontFamily: 'Arial',
                fontSize: '16px',
                color: '#12345b',
                align: 'center',
                lineSpacing: 3,
                wordWrap: { width: 310 }
            }
        ).setOrigin(0.5);
        c.add([fondo,g,vecino,titulo,texto]);
        const cerrar = (mensaje) => {
            this.cerrarExtra();
            this.actualizarHud();
            this.hablar('Tato',mensaje);
        };
        this.botonPanel(c,-125,105,300,'Compartir 20 litros',()=>{
            if(this.aguaAlmacenada<20) {
                texto.setText('No tienes 20 L disponibles.\\nConserva tu reserva.');
                return;
            }
            this.aguaAlmacenada-=20;
            this.aguaCompartida+=20;
            this.reproducirSonido('exito3', 0.45);
            cerrar('¡Gracias por compartir agua con tu vecino!');
        },0xfacc15);
        this.botonPanel(c,165,105,250,'Conservar mi reserva',()=>cerrar('Conservaste el agua para tu hogar.'),0x1557b0);
    }

    mostrarNoche() {
        this.cerrarExtra();
        this.panelExtra = this.crearPanel('Sobrevive al corte',`Agua limpia: ${this.aguaAlmacenada} L   |   Reutilizable: ${this.aguaReutilizable} L`);
        const tareas = [['alimentos','Alimentos',15,false],['higiene','Higiene',20,false],['sanitario','Sanitario',15,true],['limpieza','Limpieza',10,true]];
        tareas.forEach(([id,nombre,litros,gris],i)=>{
            const hecha=this.tareasHechas.has(id);
            this.botonPanel(this.panelExtra, i%2?135:-135,-35+Math.floor(i/2)*65,250,`${hecha?'✓ ':''}${nombre} · ${litros} L`,()=>{
                if(hecha) return;
                this.elegirAgua(id,nombre,litros,gris);
            },hecha?0x16835e:0x0e76a8);
        });
        this.botonPanel(this.panelExtra,0,125,250,'Finalizar noche',()=>this.mostrarResumen(),0x174b70);
    }

    elegirAgua(id,nombre,litros,gris) {
        this.cerrarExtra();
        this.panelExtra=this.crearPanel(nombre,`Necesitas ${litros} L. Selecciona el tipo de agua.`);
        const usar=(reutilizable)=>{
            const clave=reutilizable?'aguaReutilizable':'aguaAlmacenada';
            if(this[clave]<litros) return this.hablar('Tato','No tienes suficiente agua de ese tipo.');
            this[clave]-=litros; this.aguaUsada+=litros; if(reutilizable) this.aguaGrisUsada+=litros; this.tareasHechas.add(id);
            this.reproducirSonido('exito3', 0.45);
            this.actualizarHud(); this.mostrarNoche();
        };
        this.botonPanel(this.panelExtra,0,-15,440,`Agua limpia (${this.aguaAlmacenada} L)`,()=>usar(false));
        if(gris) this.botonPanel(this.panelExtra,0,50,440,`Reutilizable (${this.aguaReutilizable} L)`,()=>usar(true));
        this.botonPanel(this.panelExtra,0,125,180,'Volver',()=>this.mostrarNoche(),0x64748b);
    }

    mostrarResumen() {
        this.cerrarExtra();
        const hechas=['alimentos','higiene','sanitario','limpieza'].filter(id=>this.tareasHechas.has(id)).length;
        const stars = this.calcularEstrellas();
        if (!this.resultadoGuardado) {
            this.resultadoGuardado = true;
            if (hechas === 4) this.reproducirSonido('victoria3', 0.5);
            const store = useGameStore.getState();
            store.setEstrellas(3, stars);
            if (hechas === 4) store.unlockLevel(4);
        }
        this.panelExtra=this.crearPanel('Resumen del nivel',`${'★'.repeat(stars)}${'☆'.repeat(3-stars)}  |  Actividades: ${hechas}/4`);
        const texto=this.add.text(0,15,`Reserva al corte: ${this.aguaInicialNoche} L\nAgua recuperada: ${this.aguaRecuperada} L\nAgua compartida: ${this.aguaCompartida} L\nAgua utilizada: ${this.aguaUsada} L\nAgua restante: ${this.aguaAlmacenada+this.aguaReutilizable} L\nDesperdicio por fuga: ${this.aguaDesperdiciada} L\nFactura: $${(45000 + this.aguaDesperdiciada * 10).toLocaleString('es-CO')}`,{fontFamily:'Arial',fontSize:'16px',color:'#174b70',align:'center',lineSpacing:4}).setOrigin(.5);
        this.panelExtra.add(texto);
        this.botonPanel(this.panelExtra,0,150,240,'Salir al mapa',()=>EventBus.emit('game:exit'));
    }

    repararFuga() {

        if (!this.hayAgua) return;
        if (!this.fugaActiva) return;
        if (!this.fugaDetectada) return;

        if (Math.abs(this.inspector.x - this.duchaX) > 110) {
            return;
        }

        if (this.piezasKit <= 0) {
            this.hablar('Tato', 'No tienes piezas disponibles.');
            return;
        }

        this.piezasKit--;

        this.fugaActiva = false;
        this.fugaReparada = true;
        this.detenerGoteo();
        this.detenerDetector();
        this.reproducirSonido('exito3', 0.45);

        if (this.eventoFuga) {
            this.eventoFuga.remove(false);
        }

        if (this.marcaFuga) {
            this.tweens.killTweensOf(this.marcaFuga);
            this.marcaFuga.destroy();
            this.marcaFuga = null;
        }

        this.iluminacion.setAlpha(0);

        this.hablar(
            'Tato',
            `¡Excelente! Reparaste la fuga. Se desperdiciaron ${this.aguaDesperdiciada} litros antes de solucionarla.`
        );

        this.actualizarHud();



    }

    // =====================================
    // CORTE DE AGUA
    // =====================================

    cortarAgua() {
        this.detenerGoteo();
        this.detenerDetector();
        this.reproducirSonido('alerta3', 0.35);
        
        this.cerrarKit();
        this.cerrarExtra();
        this.hayAgua = false;
        this.fugaActiva = false;

        if (this.eventoFuga) {
            this.eventoFuga.remove(false);
        }

        if (this.marcaFuga) {
            this.tweens.killTweensOf(this.marcaFuga);
            this.marcaFuga.destroy();
            this.marcaFuga = null;
        }

        this.iluminacion
            .setFillStyle(0x07152e)
            .setAlpha(0.45);

        this.mensaje
            .setText('¡Se ha cortado el suministro de agua!')
            .setVisible(true);

        this.hablar(
            'Tato',
            `Llegó la noche. Tenemos ${this.aguaAlmacenada} litros para realizar las actividades esenciales.`
        );

        this.reservaLimpiaCorte = this.aguaAlmacenada;
        this.aguaInicialNoche = this.aguaAlmacenada + this.aguaReutilizable;
        this.actualizarHud();
        this.noche = true;
        this.mostrarNoche();
    }

    // =====================================
    // MOVIMIENTO
    // =====================================

    moverInspector() {

        if (this.cursors.left.isDown) {

            this.inspector.x -= 2;
            this.inspector.setFlipX(true);
            this.inspector.play('caminar3', true);

        } else if (this.cursors.right.isDown) {

            this.inspector.x += 2;
            this.inspector.setFlipX(false);
            this.inspector.play('caminar3', true);

        } else {

            this.inspector.anims.stop();
            this.inspector.setTexture('inspector3');
            this.inspector.setFlipX(false);
        }

        this.inspector.setDisplaySize(155, 235);

        this.inspector.x = Phaser.Math.Clamp(
            this.inspector.x, 85, 880
        );
    }

    // =====================================
    // INTERACCIÓN CON EL TANQUE
    // =====================================

    interactuarTanque(presionoE) {

        if (this.inspector.x >= 630 && this.inspector.x <= 730) {

            this.mensaje.setVisible(true);

            if (this.aguaAlmacenada >= this.capacidadTanque) {

                this.mensaje.setText('El tanque está lleno');

            } else {

                this.mensaje.setText('Presiona E para llenar el tanque');
            }

            if (presionoE && this.aguaAlmacenada < this.capacidadTanque) {
                this.reproducirSonido('agua3', 0.3);

                this.aguaAlmacenada = Math.min(
                    this.aguaAlmacenada + 10,
                    this.capacidadTanque
                );

                if (this.aguaAlmacenada === this.capacidadTanque) this.reproducirSonido('exito3', 0.45);
                this.actualizarHud();
            }

        } else {

            this.mensaje.setVisible(false);
        }
    }

    // =====================================
    // UPDATE
    // =====================================

    update(time, delta) {

        if (this.kitAbierto || this.panelExtra || this.noche) return;
    
        this.moverInspector();
    
        const presionoE = Phaser.Input.Keyboard.JustDown(this.keyE);
        const presionoD = Phaser.Input.Keyboard.JustDown(this.keyD);
        const presionoR = Phaser.Input.Keyboard.JustDown(this.keyR);
    
        if (!this.hayAgua) return;
    
        this.aguja.angle += (
            this.fugaActiva ? 360 : 30
        ) * delta / 1000;
    
        if (presionoD) {
            this.usarDetector();
        }
    
        if (presionoR) {
            this.abrirKit();
        }
    
        if (
            this.fugaActiva &&
            Math.abs(this.inspector.x - this.duchaX) <= 110
        ) {
    
            this.mensaje.setVisible(true);
    
            this.mensaje.setText(
                this.fugaDetectada
                    ? 'Utiliza el kit o presiona R'
                    : 'Usa el detector o presiona D'
            );
    
            return;
        }
    
        if (this.inspector.x < 250 || this.inspector.x > 760) {
            const id = this.inspector.x < 250 ? 'cocina' : 'lavadora';
            this.mensaje.setVisible(true).setText(this.tareasHechas.has(id) ? 'Actividad realizada' : 'Presiona E para ahorrar agua');
            if (presionoE) this.actividadAhorro(id);
            return;
        }
        this.interactuarTanque(presionoE);
    }
}