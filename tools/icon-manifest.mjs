// Manifiesto del catálogo de iconos profesionales (Phosphor MIT + Material Design Icons Apache-2.0).
// Formato de origen: "ph:<nombre>" usa la variante duotono; "mdi:<nombre>" el glifo sólido.
// null = el concepto no tiene un buen icono profesional y solo existe como emoji (toque opcional).

/** concepto (clave del catálogo emoji) → icono profesional */
export const CONCEPT_MAP = {
  // personas (oficios representados de forma genérica; nunca retratos)
  person: "ph:user", man: "mdi:human-male", woman: "mdi:human-female", child: "mdi:human-child", baby: "ph:baby",
  elder: "mdi:human-cane", family: "mdi:human-male-female-child", crowd: "ph:users-three", police: "mdi:police-badge",
  firefighter: "ph:fire-extinguisher", doctor: "mdi:doctor", worker: "mdi:account-hard-hat", farmer: "ph:farm",
  teacher: "ph:chalkboard-teacher", student: "ph:student", judge: "ph:gavel", scientist: "ph:flask", pilot: "ph:airplane-tilt",
  cook: "ph:chef-hat", mechanic: "ph:pipe-wrench", official: "mdi:account-tie", programmer: "ph:code", artist: "ph:paint-brush",
  singer: "ph:microphone-stage", astronaut: "ph:planet", detective: "ph:detective", athlete: "ph:person-simple-run",
  cyclist: "ph:person-simple-bike", swimmer: "ph:person-simple-swim",
  // animales
  dog: "ph:dog", cat: "ph:cat", horse: "ph:horse", cow: "ph:cow", pig: "mdi:pig", sheep: "mdi:sheep", chicken: "mdi:turkey",
  bird: "ph:bird", eagle: null, duck: "mdi:duck", fish: "ph:fish", shark: "mdi:shark", whale: null, dolphin: "mdi:dolphin",
  turtle: "mdi:turtle", snake: "mdi:snake", bear: null, wolf: null, fox: null, lion: null, tiger: null, elephant: "mdi:elephant",
  monkey: null, rabbit: "ph:rabbit", mouse: "mdi:rodent", bee: "mdi:bee", butterfly: "ph:butterfly", spider: "mdi:spider",
  deer: null, frog: null, crab: null, octopus: null, penguin: "mdi:penguin", mosquito: null,
  // vehículos
  bicycle: "ph:bicycle", car: "ph:car", taxi: "ph:taxi", bus: "ph:bus", truck: "ph:truck", tractor: "ph:tractor",
  motorcycle: "ph:motorcycle", scooter: "ph:scooter", train: "ph:train", metro: "ph:subway", tram: "ph:tram", plane: "ph:airplane",
  helicopter: "mdi:helicopter", rocket: "ph:rocket", ship: "ph:boat", sailboat: "ph:sailboat", ambulance: "ph:ambulance",
  "police-car": "ph:police-car", "fire-engine": "ph:fire-truck", construction: "ph:barricade", "traffic-light": "ph:traffic-signal",
  "fuel-pump": "ph:gas-pump",
  // lugares
  house: "ph:house", building: "ph:building-office", factory: "ph:factory", bank: "ph:bank", hospital: "ph:hospital",
  school: "mdi:school", university: "ph:graduation-cap", stadium: "mdi:stadium", government: "mdi:town-hall", church: "ph:church",
  castle: "ph:castle-turret", hotel: "ph:bed", store: "ph:storefront", mall: "ph:shopping-bag-open", bridge: "ph:bridge",
  mountain: "ph:mountains", volcano: "mdi:volcano", beach: "ph:beach-ball", island: "ph:island", desert: "ph:cactus", park: "ph:park",
  city: "ph:city", earth: "ph:globe-hemisphere-west", map: "ph:map-trifold", pin: "ph:map-pin", tent: "ph:tent",
  // economía
  "money-bag": "ph:piggy-bank", coin: "ph:coin", banknote: "ph:money", "credit-card": "ph:credit-card", "chart-up": "ph:chart-line-up",
  "chart-down": "ph:chart-line-down", "bar-chart": "ph:chart-bar", cart: "ph:shopping-cart", receipt: "ph:receipt", gem: "ph:diamond",
  briefcase: "ph:briefcase", handshake: "ph:handshake", package: "ph:package", "shopping-bags": "ph:shopping-bag", oil: "mdi:oil",
  // tecnología
  laptop: "ph:laptop", phone: "ph:device-mobile", robot: "ph:robot", satellite: "mdi:satellite-variant", antenna: "ph:cell-tower",
  battery: "ph:battery-high", plug: "ph:plug", bulb: "ph:lightbulb", gear: "ph:gear", wrench: "ph:wrench", hammer: "ph:hammer",
  tv: "ph:television", camera: "ph:camera", video: "ph:video-camera", microphone: "ph:microphone", radio: "ph:radio",
  headphones: "ph:headphones", key: "ph:key", lock: "ph:lock", shield: "ph:shield-check",
  // naturaleza y energía
  bolt: "ph:lightning", fire: "ph:fire", droplet: "ph:drop", sun: "ph:sun", cloud: "ph:cloud", rain: "ph:cloud-rain",
  storm: "ph:cloud-lightning", snow: "ph:snowflake", wind: "ph:wind", tornado: "ph:tornado", wave: "ph:waves",
  thermometer: "ph:thermometer", plant: "ph:plant", tree: "ph:tree", leaf: "ph:leaf", recycle: "ph:recycle",
  ice: "ph:thermometer-cold", rainbow: "ph:rainbow", moon: "ph:moon",
  // salud y ciencia
  pill: "ph:pill", syringe: "ph:syringe", microscope: "ph:microscope", dna: "ph:dna", "test-tube": "ph:test-tube",
  stethoscope: "ph:stethoscope", virus: "ph:virus", brain: "ph:brain",
  // sociedad, cultura, deporte, comida
  books: "ph:books", newspaper: "ph:newspaper", megaphone: "ph:megaphone", ballot: "mdi:vote", scales: "ph:scales", scroll: "ph:scroll",
  trophy: "ph:trophy", medal: "ph:medal", soccer: "ph:soccer-ball", basketball: "ph:basketball", tennis: "ph:tennis-ball",
  "american-football": "ph:football", baseball: "ph:baseball", volleyball: "ph:volleyball", boxing: "ph:boxing-glove",
  ski: "ph:person-simple-ski", music: "ph:music-notes", guitar: "ph:guitar", theater: "ph:mask-happy", film: "ph:film-reel",
  art: "ph:palette", party: "ph:confetti", gift: "ph:gift", ticket: "ph:ticket", bread: "ph:bread", wheat: "ph:grains",
  apple: "mdi:food-apple", grapes: "mdi:fruit-grapes", coffee: "ph:coffee", pizza: "ph:pizza",
  // símbolos
  siren: "ph:siren", warning: "ph:warning", prohibited: "ph:prohibit", anchor: "ph:anchor", calendar: "ph:calendar", clock: "ph:clock",
  hourglass: "ph:hourglass", bomb: "ph:bomb", heart: "ph:heart", star: "ph:star", sparkles: "ph:sparkle", check: "ph:check-circle",
  cross: "ph:x-circle", question: "ph:question"
};

/** Cola larga: iconos adicionales (sin concepto emoji) por categoría. Nombres exactos de cada conjunto. */
export const LONG_TAIL = {
  people: {
    ph: "person person-arms-spread person-simple person-simple-hike person-simple-walk person-simple-throw person-simple-tai-chi person-simple-snowboard user-focus user-sound user-gear users users-four user-circle hand-waving hand-peace hand-heart hand-pointing hand-fist hands-clapping hands-praying face-mask wheelchair wheelchair-motion identification-badge identification-card cowboy-hat baseball-cap hard-hat sunglasses eyeglasses ear eye mask-sad smiley smiley-sad smiley-meh smiley-wink thumbs-up thumbs-down baby-carriage backpack hoodie sneaker t-shirt dress pants high-heel coat-hanger",
    mdi: "account-school account-tie-woman baby-face chef-hat face-agent human-greeting human-handsup human-queue human-wheelchair karate pirate security"
  },
  animals: {
    ph: "bug bug-beetle fish-simple shrimp paw-print feather bone egg egg-crack cheese carrot pepper avocado cherries orange orange-slice",
    mdi: "bat donkey jellyfish kangaroo koala owl panda paw seal snail"
  },
  vehicles: {
    ph: "airplane-in-flight airplane-landing airplane-takeoff airplane-taxiing bulldozer cable-car car-profile car-simple crane crane-tower drone engine flying-saucer gas-can jeep lifebuoy moped parachute shipping-container steering-wheel tire traffic-cone traffic-sign train-regional train-simple trolley truck-trailer van charging-station car-battery seatbelt headlights road-horizon",
    mdi: "bus-articulated-front bus-double-decker bus-school bus-stop car-electric car-sports dump-truck excavator ferry forklift gondola motorbike-electric sail-boat submarine tank truck-delivery truck-fast truck-flatbed van-utility airplane-takeoff airplane-landing"
  },
  places: {
    ph: "barn buildings building-apartment castle-turret garage lighthouse mosque nuclear-plant signpost synagogue tipi warehouse wall windmill vault elevator stairs door swimming-pool picnic-table solar-panel solar-roof compass compass-rose globe globe-simple globe-hemisphere-east globe-stand planet house-line house-simple campfire mailbox toilet bathtub couch bed armchair chair desk lamp",
    mdi: "wall ladder saw-blade toolbox excavator pickaxe home-city home-group hospital-building warehouse domain office-building-marker home-variant pillar airport greenhouse silo water-pump home-flood gas-station barrel hospital-building"
  },
  economy: {
    ph: "barcode cash-register coin-vertical coins currency-dollar currency-eur currency-gbp currency-jpy currency-cny currency-btc currency-circle-dollar hand-coins hand-deposit hand-withdraw invoice money-wavy seal-percent shopping-bag-open shopping-cart-simple tag tag-simple wallet chart-bar-horizontal chart-donut chart-line chart-pie chart-pie-slice chart-polar chart-scatter presentation-chart ranking trend-down trend-up percent calculator briefcase-metal stamp treasure-chest crown poker-chip basket cardholder contactless-payment tip-jar",
    mdi: "cash-multiple finance trending-up trending-down safe scale-balance passport cash-fast bank-minus piggy-bank-outline sale hand-coin chart-areaspline chart-gantt bank-transfer"
  },
  tech: {
    ph: "broadcast cpu circuitry cell-tower computer-tower database desktop desktop-tower device-tablet devices hard-drive hard-drives head-circuit keyboard memory monitor mouse network plug-charging plugs robot rss security-camera sim-card terminal-window usb video-conference webcam wifi-high wifi-slash qr-code battery-full battery-charging battery-low solar-panel graphics-card projector-screen gear-six fan screwdriver toolbox nut pipe-wrench scan fingerprint password cursor-click code-block bug gif high-definition virtual-reality joystick game-controller printer speaker-high speaker-hifi",
    mdi: "transmission-tower gas-cylinder lightning-bolt ev-station fuel hydro-power flash electric-switch battery-charging-100 server-network satellite-uplink radar chip solar-power wind-turbine"
  },
  nature: {
    ph: "cloud-fog cloud-moon cloud-snow cloud-sun cloud-warning drop-half flame fire-simple flower flower-lotus flower-tulip hurricane moon-stars mountains potted-plant rainbow-cloud snowflake sun-dim sun-horizon thermometer-hot tree-evergreen tree-palm umbrella umbrella-simple wave-sine meteor shooting-star clover leaf butterfly",
    mdi: "weather-sunny weather-night weather-cloudy weather-rainy weather-pouring weather-snowy weather-windy weather-fog weather-hail weather-lightning weather-hurricane weather-partly-cloudy weather-sunset weather-tornado weather-hazy weather-snowy-rainy weather-lightning-rainy weather-dust sprout corn fruit-cherries fruit-citrus fruit-pineapple fruit-watermelon food-drumstick pine-tree palm-tree flower-tulip water-percent waves-arrow-up"
  },
  health: {
    ph: "first-aid first-aid-kit heartbeat prescription tooth flask needle bandaids hand-soap toilet-paper shower washing-machine barbell",
    mdi: "medical-bag heart-pulse bandage medication lungs bone hand-wash hospital-marker virus-outline emoticon-sick tooth-outline"
  },
  society: {
    ph: "book book-open book-open-text bookmark article newspaper-clipping quotes megaphone-simple microphone-stage piano-keys music-notes-simple vinyl-record cassette-tape film-slate film-strip film-script paint-brush paint-bucket confetti cake cooking-pot bowl-food hamburger ice-cream pint-glass wine beer-stein martini champagne fork-knife coffee-bean tea-bag medal-military golf hockey cricket racquet ping-pong court-basketball bowling-ball flag flag-banner flag-checkered gavel seal seal-check certificate exam lectern signature bell bell-ringing envelope chat chats chat-circle-text handshake graduation-cap chalkboard compass-tool pencil-ruler notebook notepad clipboard-text calendar-check calendar-blank calendar-star presentation target trophy trolley-suitcase suitcase suitcase-rolling tote umbrella-simple ticket confetti",
    mdi: "newspaper-variant television-classic cast flag-variant account-group account-voice bullhorn-variant calendar-month book-open-page-variant library school-outline podium theater vote"
  },
  symbols: {
    ph: "warning-circle warning-diamond warning-octagon info exclamation-mark check check-fat x plus minus star-half skull radioactive biohazard fallout-shelter lock-open shield-warning shield-star eye-slash timer clock-countdown calendar-blank bookmark target crosshair gauge speedometer navigation-arrow signpost path link share-network funnel sliders magnifying-glass lightbulb-filament flashlight pulse equalizer hourglass-high infinity atom magnet scan seal-warning seal-question circle-wavy-check puzzle-piece lego rug",
    mdi: ""
  },
  arrows: {
    ph: "arrow-right arrow-up-right arrow-down-right arrow-left arrow-up arrow-down arrows-left-right arrows-down-up arrow-circle-right arrow-circle-up arrow-fat-right arrows-clockwise swap shuffle repeat arrow-elbow-right arrow-u-up-right arrows-out arrows-in arrow-line-up-right path",
    mdi: ""
  }
};

/** Alias en español adicionales para iconos de la cola larga (los de los 217 conceptos heredan los suyos). */
export const EXTRA_ES = {
  windmill: "molino,molino de viento", "wind-turbine": "aerogenerador,molino eolico,energia eolica,parque eolico,eolica", "solar-panel": "placa solar,paneles solares,energia solar,fotovoltaica",
  "solar-power": "energia solar,fotovoltaica,planta solar", "nuclear-plant": "central nuclear,nuclear", crane: "grua,construccion", "crane-tower": "grua torre,obras",
  bulldozer: "excavadora,bulldozer,demolicion", excavator: "excavadora,obras", forklift: "carretilla,almacen", "dump-truck": "volquete,camion de obra",
  "truck-delivery": "reparto,entrega,mensajeria", "truck-fast": "envio rapido,envio urgente", "shipping-container": "contenedor,puerto de carga,exportacion,importacion",
  warehouse: "almacen,logistica,centro logistico", "gas-station": "gasolinera,estacion de servicio", barrel: "barril", greenhouse: "invernadero",
  silo: "silo,almacenamiento de grano", "water-pump": "bomba de agua,pozo", "home-flood": "inundacion de viviendas,casas inundadas", lighthouse: "faro",
  mosque: "mezquita", synagogue: "sinagoga", barn: "granero,establo", garage: "garaje,taller", signpost: "senal,indicador,direccion", tipi: "tipi",
  vault: "caja fuerte,camara acorazada", "swimming-pool": "piscina", "picnic-table": "area recreativa,merendero", wall: "muro,valla", stairs: "escalera,escaleras",
  elevator: "ascensor", door: "puerta", couch: "sofa", bed: "cama,dormitorio", chair: "silla", desk: "escritorio,mesa de trabajo", lamp: "lampara", bathtub: "banera",
  toilet: "bano,aseo", mailbox: "buzon,correo", compass: "brujula,orientacion", "compass-rose": "rosa de los vientos", "globe-simple": "globo terraqueo,mundo,internacional",
  planet: "planeta,espacio", "map-trifold": "mapa,plano", "map-pin": "ubicacion,lugar,localizacion", flame: "llama,fuego", hurricane: "huracan", meteor: "meteorito,asteroide",
  "shooting-star": "estrella fugaz", clover: "trebol", flower: "flor", "flower-tulip": "tulipan", "tree-palm": "palmera,tropical", "tree-evergreen": "pino,conifera,abeto",
  umbrella: "paraguas,sombrilla,lluvia", "thermometer-hot": "calor extremo,ola de calor", snowflake: "copo de nieve,nevada,frio", "sun-horizon": "amanecer,atardecer,puesta de sol",
  "cloud-fog": "niebla,bruma", "cloud-snow": "nevada,nieve", "cloud-sun": "nubes y claros,parcialmente nublado", "moon-stars": "noche,nocturno",
  "first-aid": "primeros auxilios", "first-aid-kit": "botiquin", heartbeat: "pulso,latidos,ritmo cardiaco", prescription: "receta,receta medica", tooth: "dentista,diente,dental",
  needle: "aguja,pinchazo", bandaids: "tiritas,vendaje,curas", "hand-soap": "higiene,lavado de manos", "toilet-paper": "papel higienico", shower: "ducha",
  "washing-machine": "lavadora", barbell: "gimnasio,pesas,halterofilia", flask: "matraz,laboratorio,quimica,ciencia", atom: "atomo,fisica,cuantica", magnet: "iman",
  "puzzle-piece": "pieza,rompecabezas,encaje", infinity: "infinito", skull: "calavera,muerte,peligro de muerte,fallecidos", radioactive: "radiactivo,radiacion,nuclear",
  biohazard: "riesgo biologico,bioseguridad", "fallout-shelter": "refugio antiaereo,refugio", "shield-warning": "alerta de seguridad,aviso de seguridad", "shield-star": "seguridad destacada",
  target: "diana", crosshair: "punto de mira,objetivo", gauge: "medidor,manometro", speedometer: "velocidad,velocimetro,limite de velocidad",
  "navigation-arrow": "navegacion", link: "enlace web,vinculo", "share-network": "compartir,difusion", funnel: "embudo,filtro,conversion",
  sliders: "ajustes,configuracion", "magnifying-glass": "lupa,busqueda,investigar", pulse: "pulso", equalizer: "ecualizador,audio",
  "arrow-right": "flecha", "arrow-up-right": "crecimiento,subida,aumenta,mejora", "arrow-down-right": "descenso,bajada,cae,disminuye", "arrows-left-right": "intercambio",
  "trend-up": "tendencia al alza,subida sostenida", "trend-down": "tendencia a la baja,descenso sostenido", percent: "porcentaje,por ciento,tanto por ciento", calculator: "calculo,calculadora,cuentas",
  stamp: "sello,tramite", "treasure-chest": "tesoro,cofre", crown: "corona,realeza,rey,monarquia", "poker-chip": "casino,apuestas,juego", basket: "cesta de la compra",
  "cash-register": "caja registradora,ventas,comercio", barcode: "codigo de barras,producto", wallet: "cartera,monedero", "currency-dollar": "dolar,dolares,divisa", "currency-eur": "euro,euros,divisa",
  "currency-gbp": "libra,libras esterlinas", "currency-jpy": "yen", "currency-cny": "yuan", "currency-btc": "bitcoin,criptomoneda,cripto", "hand-coins": "pago,cobro,ayudas,subvencion",
  "hand-deposit": "ingreso,deposito", "hand-withdraw": "retirada de efectivo,reintegro", "seal-percent": "descuento,oferta,rebaja", "tag-simple": "etiqueta",
  "chart-pie": "reparto,porcentajes,distribucion,tarta", "chart-donut": "reparto,distribucion", "chart-scatter": "dispersion,correlacion", "presentation-chart": "presentacion",
  ranking: "clasificacion,ranking,podio,puestos", "cell-tower": "torre de telecomunicaciones,antena,cobertura,5g", cpu: "procesador,chip,semiconductores,microchip", database: "base de datos",
  "hard-drives": "servidores,centro de datos,nube", "head-circuit": "inteligencia artificial,ia,cerebro digital", keyboard: "teclado", "qr-code": "codigo qr,qr", fingerprint: "huella dactilar,biometria,identidad",
  password: "contrasena,clave de acceso", "game-controller": "videojuegos,consola,gaming", joystick: "videojuego,arcade", "virtual-reality": "realidad virtual,gafas vr,metaverso", printer: "impresora,impresion",
  "security-camera": "camara de seguridad,videovigilancia,cctv", webcam: "videollamada,camara web", usb: "usb,pendrive", "sim-card": "tarjeta sim,movil", "speaker-high": "altavoz,sonido",
  "film-slate": "claqueta,rodaje", "film-strip": "pelicula,fotogramas", "film-script": "guion,libreto", "vinyl-record": "disco de vinilo,vinilo", "cassette-tape": "cinta,casete", "piano-keys": "piano,teclado musical",
  book: "libro", "book-open": "libro abierto,estudio,leer", article: "articulo,reportaje", "newspaper-clipping": "recorte de prensa,noticia,hemeroteca", quotes: "cita,declaracion textual,comillas",
  podcast: "podcast", lectern: "atril,discurso,conferencia", signature: "firma,firmar", certificate: "certificado,diploma,titulo", exam: "examen,oposiciones,test", seal: "sello oficial",
  "seal-check": "sello de calidad", bell: "campana,notificacion", "bell-ringing": "alarma,aviso,timbre", envelope: "carta,correo electronico", chat: "conversacion,dialogo",
  chats: "conversaciones,debate", "calendar-check": "cita confirmada,fecha confirmada", "calendar-star": "evento destacado,fecha senalada", notebook: "cuaderno,apuntes", clipboard: "portapapeles,lista,informe",
  "clipboard-text": "expediente,formulario", suitcase: "maleta,viaje,equipaje", "suitcase-rolling": "viaje,turismo,vacaciones,equipaje", tote: "bolsa de tela", flag: "bandera", "flag-checkered": "meta,final de carrera,formula 1",
  "flag-banner": "pancarta,estandarte", golf: "golf", hockey: "hockey", cricket: "criquet", racquet: "raqueta,padel,squash", "ping-pong": "tenis de mesa,ping pong", "bowling-ball": "bolos", cake: "tarta,cumpleanos,pastel,aniversario",
  "ice-cream": "helado", hamburger: "hamburguesa,comida rapida", wine: "vino,copa de vino", "beer-stein": "cerveza,jarra", "pint-glass": "cerveza,pinta,bar", martini: "coctel,copa,bar", champagne: "champan,brindis,celebracion",
  "fork-knife": "restaurante,comida,cubiertos,gastronomia", "cooking-pot": "cocina,guiso,olla", "bowl-food": "plato,comida,menu", "tea-bag": "te,infusion", "coffee-bean": "cafe en grano,cafeteria", cheese: "queso,lacteos",
  carrot: "zanahoria,verdura,hortaliza", pepper: "pimiento,pimienta,hortaliza", avocado: "aguacate", cherries: "cerezas,fruta", orange: "naranja,citricos,naranjas", egg: "huevo,huevos", feather: "pluma,ave,ligereza", bone: "hueso,fractura",
  "paw-print": "huella,mascota,animal", "bug-beetle": "insecto,escarabajo,plaga", shrimp: "gamba,marisco", jeep: "todoterreno,4x4", moped: "ciclomotor,vespa", drone: "dron,drones", "flying-saucer": "ovni,extraterrestre",
  parachute: "paracaidas,paracaidismo", lifebuoy: "salvavidas,rescate,socorro", "traffic-cone": "cono,obras,desvio", "traffic-sign": "senal de trafico,senalizacion", "steering-wheel": "volante,conducir", tire: "neumatico,rueda,pinchazo",
  "charging-station": "punto de recarga,coche electrico,cargador", "car-battery": "bateria del coche", seatbelt: "cinturon de seguridad", headlights: "faros,luces del coche", "road-horizon": "carretera,autopista,via,ruta", engine: "motor de coche",
  trolley: "carrito,carretilla,carro", van: "furgoneta,reparto", "truck-trailer": "camion,trailer,transporte de mercancias", "cable-car": "teleferico,funicular", "train-regional": "tren regional,cercanias", "train-simple": "tren,ferrocarril",
  "airplane-in-flight": "avion en vuelo,vuelo", "airplane-landing": "aterrizaje,aterriza", "airplane-takeoff": "despegue,despega", "airplane-taxiing": "rodaje en pista", "bus-school": "autobus escolar,transporte escolar",
  "bus-double-decker": "autobus turistico,dos pisos", "bus-articulated-front": "autobus articulado", "bus-stop": "parada de autobus", "car-electric": "coche electrico,vehiculo electrico", "car-sports": "coche deportivo",
  ferry: "ferry,transbordador,ferri", submarine: "submarino", tank: "tanque,carro de combate,blindado,ejercito", gondola: "gondola,telecabina", "sail-boat": "velero,regata,navegacion", "motorbike-electric": "moto electrica",
  "truck-flatbed": "camion plataforma,transporte pesado", "van-utility": "furgoneta de trabajo", buildings: "edificios,rascacielos,centro de la ciudad", "building-apartment": "bloque de pisos,apartamentos,edificio de viviendas",
  "house-line": "vivienda,casa", "house-simple": "casa,hogar", "globe-hemisphere-east": "asia,africa,europa,hemisferio oriental", "globe-stand": "globo terraqueo,geografia", campfire: "hoguera,acampada,fogata",
  "sneaker": "zapatillas,calzado,deportivas", backpack: "mochila,excursion,senderismo", hoodie: "sudadera,ropa", dress: "vestido,moda", pants: "pantalones,ropa", "t-shirt": "camiseta,textil,ropa", "high-heel": "zapato de tacon,moda", "coat-hanger": "percha,ropa,armario",
  "baseball-cap": "gorra", "cowboy-hat": "sombrero,vaquero", sunglasses: "gafas de sol", eyeglasses: "gafas,vista,optica", ear: "oreja,oido,audicion", eye: "ojo,vista,vigilancia", smiley: "sonrisa,feliz", "smiley-sad": "tristeza,triste,lamentable", "smiley-meh": "indiferencia,regular",
  "smiley-wink": "guino,ironia", "thumbs-up": "me gusta,apoyo", "thumbs-down": "rechazo,desaprobacion,critica", "hand-waving": "saludo,adios,despedida,bienvenida", "hand-peace": "paz", "hand-heart": "solidaridad,voluntariado,ayuda,donacion",
  "hand-pointing": "indicar,senalar", "hand-fist": "lucha,resistencia", "hands-clapping": "aplausos,ovacion", "hands-praying": "oracion,rezo,plegaria,luto", "face-mask": "mascarilla,pandemia", wheelchair: "discapacidad,accesibilidad,movilidad reducida",
  "wheelchair-motion": "accesibilidad,paralimpicos", "identification-badge": "acreditacion,credencial", "identification-card": "dni,documento de identidad,identificacion", "person-arms-spread": "persona con los brazos abiertos,bienvenida",
  "person-simple-hike": "senderismo,excursionismo,montana", "person-simple-walk": "paseo,caminar,peaton", "person-simple-throw": "lanzamiento,jabalina,deporte", "person-simple-tai-chi": "yoga,meditacion,bienestar", "person-simple-snowboard": "snowboard",
  "user-focus": "perfil,seguimiento", "user-sound": "locutor,presentador", "user-gear": "administrador,usuario", users: "usuarios", "users-four": "comunidad de vecinos", "user-circle": "perfil,usuario",
};

/** Alias en inglés adicionales (además de los del concepto emoji y del nombre del icono). */
export const EXTRA_EN = {
  "bar-chart": "chart,graph,bar graph", "chart-up": "stock market,stocks,shares,growth chart,rising", "chart-down": "falling,downturn,market crash",
  government: "town hall,city council,parliament building", "wind-turbine": "wind farm,wind power,wind energy", "solar-panel": "photovoltaic,solar farm",
  official: "politician,minister,mayor,executive", crowd: "people,protesters,demonstration", "money-bag": "savings,funds,finances", cart: "grocery,supermarket,prices",
  earth: "globe,world,planet", city: "town,urban,skyline", fire: "blaze,wildfire", droplet: "water,drop", ship: "vessel,freighter,cargo ship,port"
};
