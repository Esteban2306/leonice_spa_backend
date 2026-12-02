export interface StepContent {
  title: string;
  description: string;
}

export interface TreatmentContent {
  slug: string;
  /** Si se omite, el orden que ya tiene el servicio en la base se conserva. */
  displayOrder?: number;
  tagline: string;
  summary: string;
  idealFor: string[];
  benefits: string[];
  results: string;
  aftercare: string[];
  considerations: string[];
  recommendedFrequency: string | null;
  steps: StepContent[];
}

export interface CategoryContent {
  slug: string;
  displayOrder: number;
  showOnWebsite: boolean;
  iconKey: string | null;
  tagline: string | null;
  description: string | null;
  treatments: TreatmentContent[];
}

/** La web anima hasta este número de pasos sobre el video. */
export const MAX_STEPS = 8;

const DIAGNOSIS_STEP: StepContent = {
  title: 'Diagnóstico capilar',
  description:
    'Observamos tu cuero cabelludo y la fibra de tu cabello, conversamos sobre tu rutina y los procesos químicos que has tenido para ajustar el tratamiento a lo que de verdad necesitas.',
};

const FINISH_STEP: StepContent = {
  title: 'Secado y acabado',
  description:
    'Secamos y damos forma a tu cabello para que salgas con el resultado a la vista, y te explicamos cómo mantenerlo en casa.',
};

const HAIR_AFTERCARE = [
  'Usa shampoo sin sulfatos para no arrastrar los activos del tratamiento.',
  'Aplica protector térmico antes de secador o plancha.',
  'Cuéntanos en tu próxima visita cómo respondió tu cabello para ajustar el plan.',
];

/** Pregunta frecuente: cuál terapia me conviene. Se repite en las cuatro terapias de fibra. */
const WHICH_THERAPY =
  'Si dudas entre hidratación, nutrición y reparación: el cabello opaco o con frizz leve pide hidratación, el seco y rebelde pide nutrición, y el que se quiebra o está dañado por químicos pide reparación. En el diagnóstico lo definimos contigo.';

const NOT_MEDICAL =
  'Es un servicio cosmético de cuidado del cuero cabelludo, no un tratamiento médico.';

const SCALP_CONDITION =
  'Si tienes una afección del cuero cabelludo diagnosticada, o lo tienes irritado o con heridas, avísanos antes de agendar y consúltalo con tu dermatólogo.';

export const TREATMENT_CONTENT: CategoryContent[] = [
  {
    slug: 'spa-capilar',
    displayOrder: 0,
    showOnWebsite: true,
    iconKey: 'droplets',
    tagline: 'Terapias que devuelven agua, nutrición y fuerza a tu cabello.',
    description:
      'Cada terapia empieza con un diagnóstico de tu cuero cabelludo y tu fibra capilar. Así elegimos qué necesita tu cabello hoy: agua, aceites, proteína o un sellado que lo proteja.',
    treatments: [
      {
        slug: 'terapia-de-hidratacion',
        displayOrder: 1,
        tagline: 'Agua para un cabello opaco, áspero y con frizz.',
        summary:
          'Hidratar es reponer el agua que tu cabello pierde a diario con el lavado, el sol y el calor. Trabajamos con una mascarilla de activos humectantes que ayudan a la fibra a retener agua, para que recupere suavidad, movimiento y brillo. Es la terapia que más suele necesitar un cabello opaco, áspero o con frizz leve.',
        idealFor: [
          'Cabello opaco o áspero al tacto',
          'Frizz que aparece con la humedad',
          'Cabello que se enreda con facilidad',
        ],
        benefits: [
          'Suavidad que se siente desde el primer lavado',
          'Menos frizz y más movimiento',
          'Brillo natural sin sensación grasa',
        ],
        results:
          'Sales con un cabello más suave, manejable y luminoso. La hidratación se mantiene mejor cuando la acompañas con los cuidados en casa y la alternas con nutrición según tu diagnóstico.',
        aftercare: HAIR_AFTERCARE,
        considerations: [WHICH_THERAPY],
        recommendedFrequency:
          'Suele integrarse en un plan que alterna hidratación y nutrición; la frecuencia la definimos en tu diagnóstico.',
        steps: [
          DIAGNOSIS_STEP,
          {
            title: 'Lavado suave',
            description:
              'Limpiamos cuero cabelludo y largos con un shampoo suave que retira residuos sin resecar.',
          },
          {
            title: 'Mascarilla hidratante',
            description:
              'Aplicamos la mascarilla por secciones, de medios a puntas, con activos humectantes que atraen y retienen agua en la fibra.',
          },
          {
            title: 'Tiempo de acción con calor',
            description:
              'Dejamos actuar el tratamiento con calor suave para que los activos penetren mejor mientras te relajas.',
          },
          {
            title: 'Enjuague y sellado',
            description:
              'Retiramos el producto y cerramos la cutícula para que el agua se quede dentro de la fibra.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-de-nutricion',
        displayOrder: 2,
        tagline: 'Aceites que sellan y protegen medios y puntas.',
        summary:
          'Nutrir es reponer los lípidos que protegen la fibra. Con aceites y mantecas vegetales ayudamos a alinear la cutícula y reducir la porosidad, para que tu cabello se vea más denso, sedoso y protegido. Es la terapia que suele necesitar un cabello seco, rebelde o poroso por sol, calor o químicos.',
        idealFor: [
          'Puntas resecas o abiertas',
          'Cabello poroso por sol, calor o químicos',
          'Cabello que pierde el brillo rápido después del lavado',
        ],
        benefits: [
          'Puntas más selladas y suaves',
          'Menos porosidad y más protección',
          'Brillo profundo y caída sedosa',
        ],
        results:
          'Tu cabello se siente suelto, sedoso y con puntas más cuidadas. Es el complemento natural de la hidratación.',
        aftercare: HAIR_AFTERCARE,
        considerations: [
          WHICH_THERAPY,
          'Nutrir no cierra las puntas abiertas: las protege y las sella, pero solo un corte las retira.',
        ],
        recommendedFrequency:
          'Se alterna con hidratación según lo que muestre tu cabello en cada visita.',
        steps: [
          DIAGNOSIS_STEP,
          {
            title: 'Lavado suave',
            description:
              'Preparamos el cabello con un lavado que limpia sin retirar los aceites naturales del cuero cabelludo.',
          },
          {
            title: 'Aplicación nutritiva',
            description:
              'Distribuimos aceites y mantecas vegetales mechón por mechón, con énfasis en medios y puntas.',
          },
          {
            title: 'Masaje y tiempo de acción',
            description:
              'Masajeamos para repartir el producto y lo dejamos actuar con calor para potenciar la absorción.',
          },
          {
            title: 'Enjuague y sellado',
            description:
              'Retiramos el exceso y sellamos la cutícula para que la fibra conserve los lípidos.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-de-reparacion',
        displayOrder: 3,
        tagline: 'Fuerza para un cabello que se rompe y pierde forma.',
        summary:
          'Cuando la fibra está debilitada por procesos químicos, decoloración o calor, necesita proteína. La terapia de reparación aporta proteínas y aminoácidos que devuelven cuerpo y resistencia, siempre equilibrados con hidratación para no endurecer el cabello. Se centra en la proteína; si tu cabello necesita además agua y aceites, la revitalización los trabaja juntos.',
        idealFor: [
          'Cabello que se quiebra al peinarlo',
          'Cabello decolorado o con varios procesos químicos',
          'Mechones elásticos o sin forma cuando están húmedos',
        ],
        benefits: [
          'Más resistencia y menos quiebre',
          'Cuerpo y firmeza en la fibra',
          'Mejor respuesta a los siguientes tratamientos',
        ],
        results:
          'El cabello se siente más firme y resistente. La recuperación de un cabello muy dañado es gradual, por eso te proponemos un plan y revisamos tu evolución en cada sesión.',
        aftercare: [
          ...HAIR_AFTERCARE,
          'Evita nuevos procesos químicos hasta que lo revisemos juntas.',
        ],
        considerations: [
          'Requiere valoración previa: según el estado de tu cabello ajustamos los activos y el precio.',
          'La proteína en exceso endurece el cabello: por eso no es una terapia para repetir sin diagnóstico.',
          WHICH_THERAPY,
        ],
        recommendedFrequency:
          'Se programa como un plan de varias sesiones según el nivel de daño.',
        steps: [
          DIAGNOSIS_STEP,
          {
            title: 'Limpieza preparatoria',
            description:
              'Retiramos residuos para que la fibra quede lista para recibir la proteína.',
          },
          {
            title: 'Reconstrucción con proteína',
            description:
              'Aplicamos proteínas y aminoácidos por secciones para reforzar la estructura interna del cabello.',
          },
          {
            title: 'Equilibrio con hidratación',
            description:
              'Compensamos con activos hidratantes para que el cabello quede fuerte y a la vez flexible.',
          },
          {
            title: 'Sellado',
            description:
              'Cerramos la cutícula para fijar el tratamiento dentro de la fibra.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-de-rehabilitacion',
        displayOrder: 4,
        tagline: 'Vitalidad, elasticidad y brillo para un cabello cansado.',
        summary:
          'La revitalización es nuestra terapia integral: en una misma sesión reconstruimos con proteína, hidratamos y nutrimos la fibra para devolverle vitalidad, elasticidad y brillo a un cabello apagado y castigado por años de químicos o calor. A diferencia de la reparación, que se centra en la proteína, aquí trabajamos fuerza, agua y lípidos juntos. La pensamos como el inicio de un plan de recuperación.',
        idealFor: [
          'Cabello apagado y sin vida por años de químicos',
          'Cabello que no responde a tratamientos sencillos',
          'Quien quiere recuperar su cabello antes de un nuevo cambio',
        ],
        benefits: [
          'Trabaja fuerza, agua y lípidos en una sola visita',
          'Cabello más suave, flexible y con brillo desde la primera sesión',
          'Base sana para continuar con un plan de cuidado',
        ],
        results:
          'Notas un cabello más suave, fuerte y fácil de peinar. Por la profundidad del daño, la mejora es progresiva y la acompañamos con seguimiento.',
        aftercare: [
          ...HAIR_AFTERCARE,
          'Evita nuevos procesos químicos mientras avanzamos en el plan.',
        ],
        considerations: [
          'Si tu cabello solo necesita proteína, la terapia de reparación puede ser suficiente: en el diagnóstico te decimos cuál te conviene.',
        ],
        recommendedFrequency:
          'Se plantea como el inicio de un plan; la frecuencia la definimos según tu evolución.',
        steps: [
          DIAGNOSIS_STEP,
          {
            title: 'Limpieza profunda',
            description:
              'Retiramos residuos de productos y siliconas para que los activos lleguen a la fibra.',
          },
          {
            title: 'Reconstrucción',
            description:
              'Reforzamos la estructura con proteína en las zonas más debilitadas.',
          },
          {
            title: 'Hidratación y nutrición',
            description:
              'Devolvemos agua y aceites a la fibra para que recupere elasticidad y suavidad.',
          },
          {
            title: 'Sellado con calor',
            description:
              'Sellamos la cutícula con calor controlado para fijar todo lo aplicado.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-antiacida',
        displayOrder: 5,
        tagline: 'Equilibrio de pH para una cutícula cerrada y brillante.',
        summary:
          'También conocida como tratamiento ácido o sellado ácido. El cabello sano es naturalmente ácido (alrededor de pH 5,5). Tintes, alisados y algunos shampoos lo vuelven alcalino y abren la cutícula, lo que deja la fibra porosa y opaca. Esta terapia trabaja con activos de pH ácido que ayudan a cerrar la cutícula y fijar el brillo y el color.',
        idealFor: [
          'Cabello teñido o con alisado',
          'Cabello poroso que pierde el color rápido',
          'Frizz y falta de brillo después de procesos químicos',
        ],
        benefits: [
          'Cutícula más cerrada y uniforme',
          'Brillo y suavidad visibles',
          'Ayuda a conservar color y tratamientos previos',
        ],
        results:
          'El cabello refleja más luz, se siente liso al tacto y el color se ve más vivo.',
        aftercare: HAIR_AFTERCARE,
        considerations: [
          'Se aplica después de un proceso químico, no antes: su función es cerrar la cutícula que el proceso dejó abierta.',
          'No es una terapia de reparación: equilibra el pH y sella, pero no aporta proteína.',
        ],
        recommendedFrequency: null,
        steps: [
          DIAGNOSIS_STEP,
          {
            title: 'Lavado',
            description:
              'Limpiamos el cabello para preparar la fibra a recibir el tratamiento.',
          },
          {
            title: 'Aplicación ácida',
            description:
              'Aplicamos el tratamiento de pH ácido de medios a puntas, de forma uniforme.',
          },
          {
            title: 'Tiempo de acción',
            description:
              'Dejamos actuar para que la cutícula se cierre y la fibra recupere su equilibrio.',
          },
          {
            title: 'Enjuague y mascarilla',
            description:
              'Retiramos el producto y finalizamos con una mascarilla que suaviza.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'termopurificacion',
        displayOrder: 6,
        tagline: 'Limpieza profunda del cuero cabelludo con calor y vapor.',
        summary:
          'Un cuero cabelludo limpio es la base de un cabello sano. En la termopurificación usamos calor y vapor para abrir los poros y retirar el exceso de grasa, residuos de productos y células muertas que se acumulan y que un lavado en casa no alcanza a remover; después exfoliamos, lavamos con un shampoo purificante y equilibramos. Se centra en la limpieza; si quieres sumar un masaje largo de cabeza, cuello y hombros, el spa coreano es la opción.',
        idealFor: [
          'Cuero cabelludo graso o con acumulación de productos',
          'Sensación de pesadez o picor en la raíz',
          'Quien usa mucho producto de peinado',
        ],
        benefits: [
          'Cuero cabelludo limpio y fresco',
          'Raíz más ligera y con volumen',
          'Mejor absorción de los tratamientos posteriores',
        ],
        results:
          'Sientes la cabeza ligera y fresca, con una raíz suelta y un cabello que se ve limpio por más tiempo.',
        aftercare: [
          'Evita productos pesados en la raíz los días siguientes.',
          'Lava con agua tibia, no caliente.',
          'Cuéntanos si notas cambios en grasa o picor para ajustar el plan.',
        ],
        considerations: [NOT_MEDICAL, SCALP_CONDITION],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Diagnóstico del cuero cabelludo',
            description:
              'Revisamos tu cuero cabelludo para identificar grasa, residuos o sensibilidad.',
          },
          {
            title: 'Vapor',
            description:
              'Aplicamos vapor para abrir los poros y ablandar los residuos acumulados.',
          },
          {
            title: 'Exfoliación suave',
            description:
              'Retiramos células muertas y acumulación de producto con movimientos suaves.',
          },
          {
            title: 'Lavado purificante',
            description:
              'Lavamos con un shampoo purificante y masajeamos para activar la circulación.',
          },
          {
            title: 'Tratamiento equilibrante',
            description:
              'Aplicamos un tratamiento que calma y equilibra el cuero cabelludo.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-de-control',
        displayOrder: 7,
        tagline: 'Equilibrio para un cuero cabelludo con grasa o descamación.',
        summary:
          'La terapia de control se enfoca en el cuero cabelludo: ayuda a regular el exceso de grasa y la descamación para que tu cabello luzca limpio por más tiempo y la raíz se sienta cómoda. Primero identificamos si lo tuyo es exceso de grasa, descamación o sensibilidad, y según eso elegimos el shampoo y los activos.',
        idealFor: [
          'Raíz que se engrasa rápido',
          'Descamación o caspa leve',
          'Cuero cabelludo con picor o incomodidad',
        ],
        benefits: [
          'Raíz más limpia por más tiempo',
          'Cuero cabelludo más calmado',
          'Cabello con más volumen desde la raíz',
        ],
        results:
          'Notas una raíz más ligera y un cuero cabelludo cómodo. Los cambios en la producción de grasa se ven con constancia y buenos hábitos en casa.',
        aftercare: [
          'Evita lavar con agua muy caliente.',
          'No apliques acondicionador ni aceites en la raíz.',
          'Mantén cepillos y fundas de almohada limpios.',
        ],
        considerations: [
          NOT_MEDICAL,
          'Si la caspa o la grasa persisten varias semanas, o hay enrojecimiento, picor intenso o caída del cabello, te recomendamos una valoración dermatológica.',
        ],
        recommendedFrequency:
          'Funciona mejor como plan de varias sesiones que definimos en tu diagnóstico.',
        steps: [
          {
            title: 'Diagnóstico del cuero cabelludo',
            description:
              'Identificamos el tipo de desequilibrio: exceso de grasa, descamación o sensibilidad.',
          },
          {
            title: 'Limpieza específica',
            description:
              'Lavamos con un shampoo de control elegido según tu diagnóstico.',
          },
          {
            title: 'Tratamiento de cuero cabelludo',
            description:
              'Aplicamos activos que ayudan a regular la grasa y calmar la descamación.',
          },
          {
            title: 'Masaje',
            description:
              'Masajeamos el cuero cabelludo para activar la circulación y repartir el tratamiento.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-kiss',
        displayOrder: 8,
        tagline: 'Cuidado suave para el cabello de los más pequeños.',
        summary:
          'La terapia kids es un tratamiento pensado para el cabello de niñas y niños. Adaptamos los productos y los tiempos a una fibra más delicada y a un cuero cabelludo sensible: lavado suave, una mascarilla hidratante y nutritiva, desenredado cuidadoso y un secado a temperatura moderada. No usamos alisadores químicos.',
        idealFor: [
          'Cabello infantil seco, con frizz o que se enreda mucho',
          'Niñas y niños con cabello rizado o texturizado que se quiebra',
          'Cabello que necesita un cuidado suave antes de una ocasión especial',
        ],
        benefits: [
          'Cabello más suave y fácil de desenredar',
          'Hidratación y brillo con productos suaves',
          'Un momento de cuidado tranquilo para el peque',
        ],
        results:
          'El cabello queda suave, brillante y mucho más fácil de peinar. Te explicamos cómo desenredar y cuidar el cabello en casa para que dure más.',
        aftercare: [
          'Usa shampoo y acondicionador suaves, pensados para niños: los productos de adulto pueden ser agresivos para su cuero cabelludo.',
          'Desenreda de puntas a raíz con un peine de dientes anchos, sin tirones.',
          'Evita coletas o trenzas muy tirantes: la tensión debilita la fibra.',
        ],
        considerations: [
          'Requiere valoración previa: revisamos el cabello y el cuero cabelludo y definimos el tratamiento y el precio.',
          'El calor se usa a temperatura moderada y solo si el niño puede estar tranquilo: las orejas y la cara son muy sensibles.',
          'Si hay picor, descamación o caída, te recomendamos consultar antes con el pediatra o un dermatólogo.',
        ],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Valoración del cabello y del cuero cabelludo',
            description:
              'Revisamos la textura, el estado de la fibra y la sensibilidad del cuero cabelludo, y conversamos contigo sobre su rutina.',
          },
          {
            title: 'Lavado suave',
            description:
              'Lavamos con productos suaves y de pH amable, sin tirones, para limpiar sin resecar.',
          },
          {
            title: 'Desenredado cuidadoso',
            description:
              'Desenredamos de puntas a raíz, con peine de dientes anchos y acondicionador, para no maltratar la fibra.',
          },
          {
            title: 'Mascarilla hidratante y nutritiva',
            description:
              'Aplicamos una mascarilla suave por secciones y la dejamos actuar para devolver agua y suavidad al cabello.',
          },
          {
            title: 'Enjuague',
            description:
              'Retiramos el producto con agua tibia hasta dejar el cabello limpio y suelto.',
          },
          {
            title: 'Secado suave y peinado',
            description:
              'Secamos a temperatura moderada y peinamos con calma; te mostramos cómo mantenerlo en casa.',
          },
        ],
      },
      {
        slug: 'terapia-bano-de-color',
        displayOrder: 9,
        tagline:
          'Brillo e intensidad para tu tono, sin el compromiso de un tinte.',
        summary:
          'El baño de color es una coloración tono sobre tono: deposita pigmento sobre la fibra para realzar tu tono natural o revivir un color que se ha apagado. Su fórmula es más suave que la de un tinte permanente y se va desvaneciendo de forma gradual con los lavados, sin dejar una raíz marcada. No aclara tu color base y cubre pocas canas.',
        idealFor: [
          'Color apagado o con reflejos no deseados',
          'Quien quiere más brillo e intensidad en su tono',
          'Canas leves que quieres disimular sin un tinte permanente',
        ],
        benefits: [
          'Color más vivo y uniforme',
          'Brillo inmediato',
          'Se desvanece de forma gradual, sin raíz marcada',
        ],
        results:
          'Tu tono se ve más intenso y luminoso. El efecto es temporal: se va suavizando con los lavados (suele durar entre 4 y 6 semanas, y menos si lavas a diario).',
        aftercare: [
          'Usa shampoo sin sulfatos y para cabello con color.',
          'Lava con agua tibia, no muy caliente, para que el pigmento dure más.',
          'Protege tu cabello del sol y del cloro.',
        ],
        considerations: [
          'Funciona mejor sobre cabello con pocas canas (menos de un 40 a 50 %); con más, la cobertura es parcial.',
          'Si buscas cubrir canas por completo, aclarar tu color o un cambio drástico, te orientamos en el diagnóstico hacia otra alternativa, como Color + Terapia.',
          'Si has tenido alergia a tintes o colorantes, cuéntanoslo antes de agendar.',
        ],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Diagnóstico de color',
            description:
              'Revisamos tu tono actual y lo que quieres lograr para elegir el pigmento adecuado.',
          },
          {
            title: 'Lavado',
            description:
              'Preparamos la fibra para que el color se deposite de forma pareja.',
          },
          {
            title: 'Aplicación del baño de color',
            description:
              'Aplicamos el color por secciones, de raíz a puntas o donde lo necesites.',
          },
          {
            title: 'Tiempo de pose',
            description:
              'Dejamos actuar el pigmento el tiempo que pide tu cabello.',
          },
          {
            title: 'Enjuague y sellado',
            description:
              'Retiramos y sellamos la cutícula para fijar el color y el brillo.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'color-terapia',
        tagline: 'Cambia de color y cuida tu fibra en la misma visita.',
        summary:
          'Color + Terapia es un cambio de color acompañado de un tratamiento que protege y repara la fibra. Diagnosticamos tu cabello, definimos contigo el tono, protegemos la fibra durante la coloración y al terminar aplicamos una terapia que devuelve hidratación, brillo y suavidad. Es una forma más cuidadosa de cambiar de color: el tinte, y más aún la decoloración, abren la cutícula y dejan el cabello más poroso.',
        idealFor: [
          'Quien quiere cambiar o renovar su color sin maltratar su cabello',
          'Cabello que ya se siente seco o poroso después de teñirlo',
          'Quien busca un color con brillo y una fibra suave',
        ],
        benefits: [
          'Color nuevo con la fibra protegida y cuidada',
          'Cabello más hidratado y brillante después del color',
          'Un solo servicio que une el cambio y el cuidado',
        ],
        results:
          'Sales con el color que acordamos, brillante y con un cabello más suave que después de un tinte convencional. Los resultados dependen del color de partida y del estado de tu cabello.',
        aftercare: [
          'Espera al menos 48 horas antes del primer lavado para que la cutícula cierre y el color se fije.',
          'Usa shampoo, acondicionador y mascarilla para cabello con color, sin sulfatos.',
          'Lava con agua tibia, no muy caliente, para que el color dure más.',
          'Aplica protector térmico antes de secador o plancha y protege tu cabello del sol y del cloro.',
        ],
        considerations: [
          'Requiere valoración previa: el color de partida, el estado de tu cabello y el tono que buscas definen la fórmula y el precio final.',
          'Un cambio muy marcado, o que necesite decolorar, puede requerir más de una sesión para cuidar la fibra.',
          'Si has tenido alergia a tintes, cuéntanoslo antes de agendar.',
        ],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Diagnóstico y definición del color',
            description:
              'Revisamos tu color actual, el estado de la fibra y tu historial químico, y definimos contigo el tono y la fórmula.',
          },
          {
            title: 'Preparación y protección de la fibra',
            description:
              'Preparamos el cabello y protegemos la fibra para que el proceso de color la maltrate lo menos posible.',
          },
          {
            title: 'Aplicación del color',
            description:
              'Aplicamos el color por secciones, de raíz a puntas o donde lo necesites, cuidando la uniformidad.',
          },
          {
            title: 'Tiempo de pose',
            description:
              'Dejamos actuar el color el tiempo que pide tu cabello y revisamos el resultado mientras tanto.',
          },
          {
            title: 'Enjuague y lavado',
            description:
              'Retiramos el color y lavamos con productos para cabello teñido que cierran la cutícula.',
          },
          {
            title: 'Terapia posterior',
            description:
              'Aplicamos una terapia de hidratación o reparación, según lo que muestre tu cabello, para devolver agua, suavidad y brillo.',
          },
          FINISH_STEP,
        ],
      },
      {
        slug: 'terapia-disciplinate',
        tagline:
          'Un alisado suave que controla el frizz sin aplanar tu cabello.',
        summary:
          'La terapia disciplinate es un alisado suave: controla el frizz y el volumen y le da disciplina al cabello sin buscar un liso total. A diferencia del alisado, el efecto es más gradual y deja más movimiento natural, por eso es una buena opción si tu cabello es ondulado o si quieres controlarlo sin alisarlo del todo. Como lleva producto y calor, empezamos con una valoración.',
        idealFor: [
          'Cabello ondulado con frizz y volumen difíciles de controlar',
          'Quien quiere un cabello más manejable pero con movimiento',
          'Quien busca un efecto más suave y natural que un alisado',
        ],
        benefits: [
          'Menos frizz y volumen',
          'Cabello más manejable y fácil de peinar',
          'Movimiento natural con brillo',
        ],
        results:
          'Tu cabello se ve más disciplinado, brillante y fácil de llevar, sin quedar completamente liso. La duración depende de tu tipo de cabello y de los cuidados en casa.',
        aftercare: [
          'Espera para el primer lavado el tiempo que te indiquemos: lo habitual en este tipo de tratamientos es entre 48 y 72 horas. Mientras tanto, evita mojarlo y los recogidos tensos o ganchos que marquen el cabello.',
          'En el primer lavado usa agua tibia, nunca caliente.',
          'Usa shampoo sin sulfatos ni sal para prolongar el efecto.',
          'Evita el cloro y el agua salada, que acortan la duración.',
        ],
        considerations: [
          'Requiere valoración previa: tu historial químico y el estado de tu cabello definen la fórmula y el precio final.',
          'No se recomienda en un cabello muy debilitado o recién decolorado: primero lo recuperamos.',
          'Si estás embarazada, tienes alergias o una condición del cuero cabelludo, cuéntanoslo antes de agendar.',
        ],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Valoración del cabello',
            description:
              'Revisamos tu historial químico, la textura y la resistencia de la fibra para elegir la fórmula y confirmar que tu cabello está listo.',
          },
          {
            title: 'Lavado clarificante y secado',
            description:
              'Lavamos con un shampoo clarificante que retira residuos y abre la cutícula, y secamos el cabello antes de aplicar.',
          },
          {
            title: 'Aplicación por mechones',
            description:
              'Aplicamos el producto mechón por mechón, de raíz a puntas, con cuidado en las zonas más sensibilizadas.',
          },
          {
            title: 'Tiempo de pose',
            description:
              'Dejamos actuar el tiempo que indica el producto según la textura de tu cabello.',
          },
          {
            title: 'Secado',
            description:
              'Secamos el cabello con el producto puesto, sección por sección.',
          },
          {
            title: 'Sellado con calor controlado',
            description:
              'Sellamos mechón por mechón con calor a la temperatura que pide tu fibra, sin maltratarla.',
          },
          {
            title: 'Mascarilla y enjuague',
            description:
              'Aplicamos una mascarilla, la dejamos actuar y enjuagamos para dejar el cabello suave y brillante.',
          },
          {
            title: 'Indicaciones de cuidado',
            description:
              'Te explicamos cómo lavar y peinar los primeros días para que el efecto dure más.',
          },
        ],
      },
      {
        slug: 'terapia-express',
        tagline: 'Un cabello hermoso para tu ocasión especial.',
        summary:
          'La terapia express capilar es el tratamiento ideal para lucir un cabello hermoso en una ocasión especial. Incluye lavado con shampoo profesional, preparación capilar, una mascarilla de 15 minutos con vapor para potenciar el tratamiento, secado y planchado para un acabado suave, brillante y elegante. No requiere valoración previa.',
        idealFor: [
          'Un evento, una celebración o un día especial',
          'Quien quiere un acabado liso, suave y brillante sin un proceso largo',
          'Quien quiere cuidar su cabello y salir peinada en la misma visita',
        ],
        benefits: [
          'Mascarilla con vapor que potencia el tratamiento',
          'Acabado suave, brillante y elegante',
          'Resultado listo en una sola visita de 1 h 30 min',
        ],
        results:
          'Sales con un cabello suave, brillante y planchado, listo para tu ocasión. El acabado liso se mantiene mejor si evitas la humedad y no lo lavas los días siguientes.',
        aftercare: [
          'Evita la humedad y el sudor intenso para que el acabado dure más.',
          'Duerme con el cabello suelto o recogido muy suave, sin gomas que lo marquen.',
          'Si te lo lavas, usa protector térmico antes de volver a secarlo o plancharlo.',
        ],
        considerations: [
          'No es un alisado permanente: al lavarte, tu cabello vuelve poco a poco a su forma natural.',
          'No requiere valoración previa; si tienes un proceso químico reciente o el cabello muy dañado, cuéntanoslo al agendar.',
        ],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Lavado con shampoo profesional',
            description:
              'Lavamos tu cabello con un shampoo profesional que limpia y lo deja listo para el tratamiento.',
          },
          {
            title: 'Preparación capilar',
            description:
              'Preparamos el cabello y lo dividimos por secciones para aplicar el tratamiento de forma pareja.',
          },
          {
            title: 'Mascarilla con vapor',
            description:
              'Aplicamos una mascarilla y la dejamos actuar 15 minutos con vapor, que ayuda a que los activos penetren mejor.',
          },
          {
            title: 'Secado',
            description:
              'Retiramos la mascarilla y secamos el cabello sección por sección.',
          },
          {
            title: 'Planchado y acabado',
            description:
              'Planchamos para lograr un acabado suave, brillante y elegante, listo para tu ocasión.',
          },
        ],
      },
      {
        slug: 'alisado',
        displayOrder: 0,
        tagline: 'Cabello liso, sin frizz y más fácil de llevar.',
        summary:
          'El alisado modifica la forma de la fibra para reducir el frizz, el volumen y las ondas. Aplicamos un producto alisador profesional mechón por mechón, lo secamos y lo sellamos con plancha, y terminamos con una mascarilla y el enjuague. Como trabaja con producto y calor, empezamos siempre con una valoración: tu historial químico y el estado de tu cabello definen la fórmula y el resultado posible.',
        idealFor: [
          'Frizz y volumen difíciles de controlar',
          'Quien quiere ahorrar tiempo en el peinado diario',
          'Cabello con ondas o rizos que prefiere llevar liso',
        ],
        benefits: [
          'Menos frizz y volumen',
          'Peinado diario más rápido',
          'Cabello brillante y con caída lisa',
        ],
        results:
          'Tu cabello queda liso, brillante y manejable. El efecto se va desvaneciendo de forma gradual con los lavados y suele durar varios meses, entre 2 y 6 según tu tipo de cabello y los cuidados en casa; por eso te entregamos una rutina de mantenimiento.',
        aftercare: [
          'Espera para el primer lavado el tiempo que te indiquemos según el producto: lo habitual es entre 48 y 72 horas. Mientras tanto, evita mojarlo y los recogidos tensos, ganchos o gorros que marquen el cabello.',
          'En el primer lavado usa agua tibia, nunca caliente.',
          'Usa shampoo sin sulfatos ni sal para prolongar el alisado.',
          'Evita el cloro y el agua salada, que acortan la duración.',
          'Complementa con una terapia de postalisado para mantener la fibra cuidada.',
          'Si piensas teñirte, consúltanos antes: el orden y el tiempo entre el color y el alisado importan.',
        ],
        considerations: [
          'Requiere valoración previa: el precio final depende del largo y del estado de tu cabello.',
          'Si tienes un proceso químico reciente, lo revisamos antes de alisar; un cabello muy debilitado o recién decolorado primero necesita recuperarse.',
          'Si estás embarazada, tienes alergias o una condición del cuero cabelludo, cuéntanoslo antes de agendar.',
        ],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Valoración del cabello',
            description:
              'Revisamos tu historial químico, el grosor y la resistencia de la fibra para elegir la fórmula y confirmar que tu cabello está listo.',
          },
          {
            title: 'Lavado clarificante y secado',
            description:
              'Lavamos con un shampoo clarificante que retira residuos y abre la cutícula para que el producto penetre de forma pareja, y secamos antes de aplicar.',
          },
          {
            title: 'Aplicación por mechones',
            description:
              'Aplicamos el producto mechón por mechón, de raíz a puntas, con cuidado en la raíz y en las zonas más sensibilizadas.',
          },
          {
            title: 'Tiempo de pose',
            description:
              'Dejamos actuar el tiempo que indica el producto según la textura de tu cabello.',
          },
          {
            title: 'Secado con el producto puesto',
            description:
              'Secamos el cabello sección por sección con el producto aplicado, sin enjuagar, para dejarlo listo para el sellado.',
          },
          {
            title: 'Sellado con plancha',
            description:
              'Planchamos mechón por mechón, en secciones finas y a la temperatura que pide tu fibra, para fijar el alisado.',
          },
          {
            title: 'Mascarilla y enjuague',
            description:
              'Aplicamos una mascarilla, la dejamos actuar y enjuagamos para dejar el cabello suave, hidratado y brillante.',
          },
          {
            title: 'Indicaciones de cuidado',
            description:
              'Te explicamos cómo lavar y peinar los primeros días, y cuánto esperar para el primer lavado, para que el alisado dure más.',
          },
        ],
      },
      {
        slug: 'postalisado',
        displayOrder: 11,
        tagline: 'El cuidado que prolonga y protege tu alisado.',
        summary:
          'Después de un alisado la fibra queda más sensible. El postalisado la hidrata, la nutre y la sella con productos compatibles con tu alisado, para que se mantenga liso, suave y sin resequedad por más tiempo. No alisa por sí solo: cuida y alarga el alisado que ya tienes.',
        idealFor: [
          'Quien se hizo un alisado recientemente',
          'Alisados que empiezan a perder brillo o suavidad',
          'Puntas resecas después del proceso',
        ],
        benefits: [
          'Prolonga el efecto del alisado',
          'Devuelve suavidad y brillo',
          'Protege la fibra sensibilizada',
        ],
        results:
          'Tu alisado se ve renovado: más suave, brillante y con menos frizz.',
        aftercare: [
          'Sigue usando shampoo sin sulfatos ni sal.',
          'Aplica mascarilla de mantenimiento en medios y puntas.',
          'Usa protector térmico si vas a usar plancha.',
        ],
        considerations: [
          'No reemplaza al alisado: no cambia la forma de tu cabello, solo cuida y prolonga el alisado que ya tienes.',
        ],
        recommendedFrequency: null,
        steps: [
          DIAGNOSIS_STEP,
          {
            title: 'Lavado compatible',
            description:
              'Lavamos con productos sin sulfatos que respetan tu alisado.',
          },
          {
            title: 'Hidratación y nutrición',
            description:
              'Aplicamos una mascarilla que devuelve agua y lípidos a la fibra sensibilizada.',
          },
          {
            title: 'Sellado',
            description:
              'Sellamos la cutícula para mantener la suavidad y el liso.',
          },
          FINISH_STEP,
        ],
      },
    ],
  },
  {
    slug: 'spa-coreano',
    displayOrder: 1,
    showOnWebsite: true,
    iconKey: 'flower',
    tagline: 'Un ritual de cuero cabelludo para limpiar, soltar y descansar.',
    description:
      'Inspirado en los head spa de Corea, combina diagnóstico, limpieza profunda y un masaje largo de cuero cabelludo, cuello y hombros. Es cuidado capilar y es pausa.',
    treatments: [
      {
        slug: 'spa-coreano',
        displayOrder: 1,
        tagline: 'Limpieza profunda y un masaje que te desconecta.',
        summary:
          'El spa coreano es un ritual de cuidado del cuero cabelludo, inspirado en los head spa de Corea: revisamos su estado, lo exfoliamos y lo limpiamos en profundidad con vapor para retirar grasa, residuos y células muertas, y terminamos con un masaje prolongado de cabeza, cuello y hombros que libera tensión, una mascarilla y un tratamiento para los largos. Es más extenso que la termopurificación porque suma el masaje largo y el tratamiento capilar.',
        idealFor: [
          'Cuero cabelludo graso, con picor o acumulación de producto',
          'Quien se tiñe o decolora con frecuencia',
          'Quien necesita una pausa real para descansar',
        ],
        benefits: [
          'Cuero cabelludo limpio y fresco',
          'Alivio de la tensión en cabeza, cuello y hombros',
          'Cabello más ligero y con movimiento',
        ],
        results:
          'Sales con la cabeza ligera, el cabello limpio y suelto, y una sensación profunda de descanso.',
        aftercare: [
          'Evita productos pesados en la raíz los días siguientes.',
          'Toma agua y date un momento de calma después de la sesión.',
        ],
        considerations: [NOT_MEDICAL, SCALP_CONDITION],
        recommendedFrequency: null,
        steps: [
          {
            title: 'Diagnóstico del cuero cabelludo',
            description:
              'Observamos tu cuero cabelludo para identificar grasa, resequedad o sensibilidad y elegir los productos.',
          },
          {
            title: 'Exfoliación y vapor',
            description:
              'Exfoliamos suavemente y aplicamos vapor para soltar residuos y abrir los poros.',
          },
          {
            title: 'Limpieza profunda',
            description:
              'Lavamos con productos específicos para tu cuero cabelludo, retirando lo que el lavado diario no alcanza.',
          },
          {
            title: 'Masaje de cabeza, cuello y hombros',
            description:
              'Un masaje largo y técnico que activa la circulación y libera la tensión acumulada.',
          },
          {
            title: 'Mascarilla y tratamiento capilar',
            description:
              'Aplicamos una mascarilla para el cuero cabelludo y un tratamiento para los largos.',
          },
          FINISH_STEP,
        ],
      },
    ],
  },
];
