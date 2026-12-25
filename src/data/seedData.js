import { createEmptyWeekMenu, getMondayDateKey } from '../domain/constants.js';

/**
 * Datos de ejemplo realistas en español (plan mensual de 4 semanas rotativas,
 * Comidas de 1º, 2º y Postre + Cenas, stock inicial y catálogo de recetas familiares).
 */

export function createSeedState() {
  const week1Menu = {
      lunes: {
        comida: {
          id: 'meal_lun_c',
          first: {
            name: 'Puré de verduras casero',
            notes: 'Servir con picatostes o un chorrito de AOVE crudo',
            ingredients: [
              { name: 'Patatas', qty: '3 uds', frozen: false },
              { name: 'Zanahoria', qty: '3 uds', frozen: false },
              { name: 'Calabacín', qty: '2 uds', frozen: false },
              { name: 'Judías verdes', qty: '250 g', frozen: false },
              { name: 'Aceite de oliva', qty: '30 ml', frozen: false },
            ],
          },
          second: {
            name: 'Filetes de pollo a la plancha con limón',
            notes: 'Vuelta y vuelta con orégano y limón',
            ingredients: [
              { name: 'Pechuga de pollo', qty: '400 g', frozen: true },
              { name: 'Limón', qty: '1 ud', frozen: false },
            ],
          },
          dessert: {
            kind: 'fruta',
            name: 'Fruta (manzanas)',
            ingredients: [{ name: 'Manzanas', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_lun_n',
          name: 'Merluza al horno con patata panadera',
          notes: 'Hornear 18 min a 190 °C con limón y perejil',
          ingredients: [
            { name: 'Lomos de merluza', qty: '4 uds', frozen: true },
            { name: 'Patatas', qty: '2 uds', frozen: false },
            { name: 'Cebolla', qty: '1 ud', frozen: false },
            { name: 'Limón', qty: '1 ud', frozen: false },
          ],
        },
      },
      martes: {
        comida: {
          id: 'meal_mar_c',
          first: {
            name: 'Sopa de verduras y fideos',
            notes: 'Caldo bien caliente con zanahoria en daditos',
            ingredients: [
              { name: 'Caldo de pollo', qty: '1 L', frozen: false },
              { name: 'Fideos', qty: '150 g', frozen: false },
              { name: 'Zanahoria', qty: '2 uds', frozen: false },
            ],
          },
          second: {
            name: 'Pechuga de pollo al ajillo',
            notes: 'Dorar en sartén con ajo laminado y perejil',
            ingredients: [
              { name: 'Pechuga de pollo', qty: '450 g', frozen: true },
              { name: 'Ajo', qty: '2 dientes', frozen: false },
              { name: 'Aceite de oliva', qty: '20 ml', frozen: false },
            ],
          },
          dessert: {
            kind: 'yogures',
            name: 'Yogures naturales',
            ingredients: [{ name: 'Yogures naturales', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_mar_n',
          name: 'Tortilla francesa con ensalada de tomate',
          notes: 'Cena rápida y ligera',
          ingredients: [
            { name: 'Huevos', qty: '4 uds', frozen: false },
            { name: 'Tomates', qty: '3 uds', frozen: false },
            { name: 'Lechuga', qty: '1 bolsa', frozen: false },
          ],
        },
      },
      miercoles: {
        comida: {
          id: 'meal_mie_c',
          first: {
            name: 'Lentejas estofadas con verduras',
            notes: 'Cocción lenta 35 min con pimentón dulce',
            ingredients: [
              { name: 'Lentejas', qty: '350 g', frozen: false },
              { name: 'Zanahoria', qty: '2 uds', frozen: false },
              { name: 'Patatas', qty: '2 uds', frozen: false },
              { name: 'Pimiento verde', qty: '1 ud', frozen: false },
              { name: 'Cebolla', qty: '1 ud', frozen: false },
            ],
          },
          second: {
            name: 'Salmón a la plancha con brócoli',
            notes: 'Brócoli al vapor 6 min y salmón al limón',
            ingredients: [
              { name: 'Lomos de salmón', qty: '4 uds', frozen: true },
              { name: 'Brócoli', qty: '1 ud', frozen: false },
              { name: 'Limón', qty: '1 ud', frozen: false },
            ],
          },
          dessert: {
            kind: 'fruta',
            name: 'Fruta (plátanos)',
            ingredients: [{ name: 'Plátanos', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_mie_n',
          name: 'Crema de calabacín y quesitos',
          notes: 'Triturar bien caliente con 4 quesitos',
          ingredients: [
            { name: 'Calabacín', qty: '2 uds', frozen: false },
            { name: 'Patatas', qty: '1 ud', frozen: false },
            { name: 'Cebolla', qty: '1 ud', frozen: false },
            { name: 'Quesitos', qty: '4 uds', frozen: false },
          ],
        },
      },
      jueves: {
        comida: {
          id: 'meal_jue_c',
          first: {
            name: 'Ensalada de tomate y atún',
            notes: 'Aliñar con AOVE y una pizca de orégano',
            ingredients: [
              { name: 'Tomates', qty: '3 uds', frozen: false },
              { name: 'Lechuga', qty: '1 bolsa', frozen: false },
              { name: 'Atún en lata', qty: '2 latas', frozen: false },
            ],
          },
          second: {
            name: 'Macarrones a la boloñesa',
            notes: 'Con orégano y queso rallado al gusto',
            ingredients: [
              { name: 'Macarrones', qty: '400 g', frozen: false },
              { name: 'Carne picada', qty: '450 g', frozen: true },
              { name: 'Tomate frito', qty: '1 bote', frozen: false },
              { name: 'Cebolla', qty: '1 ud', frozen: false },
              { name: 'Queso rallado', qty: '1 bolsa', frozen: false },
            ],
          },
          dessert: {
            kind: 'yogures',
            name: 'Yogures naturales',
            ingredients: [{ name: 'Yogures naturales', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_jue_n',
          name: 'Tortilla española de patata y cebolla',
          notes: 'Cuajada jugosa a fuego medio',
          ingredients: [
            { name: 'Patatas', qty: '4 uds', frozen: false },
            { name: 'Huevos', qty: '6 uds', frozen: false },
            { name: 'Cebolla', qty: '1 ud', frozen: false },
          ],
        },
      },
      viernes: {
        comida: {
          id: 'meal_vie_c',
          first: {
            name: 'Crema suave de zanahoria',
            notes: 'Pochar cebolla antes de añadir la zanahoria',
            ingredients: [
              { name: 'Zanahoria', qty: '4 uds', frozen: false },
              { name: 'Patatas', qty: '1 ud', frozen: false },
              { name: 'Cebolla', qty: '1 ud', frozen: false },
            ],
          },
          second: {
            name: 'Arroz caldoso con pollo y garbanzos',
            notes: 'Con un toque de cúrcuma o azafrán',
            ingredients: [
              { name: 'Arroz', qty: '350 g', frozen: false },
              { name: 'Contramuslos de pollo', qty: '500 g', frozen: true },
              { name: 'Garbanzos cocidos', qty: '1 bote', frozen: false },
              { name: 'Caldo de pollo', qty: '1 L', frozen: false },
              { name: 'Tomates', qty: '2 uds', frozen: false },
            ],
          },
          dessert: {
            kind: 'fruta',
            name: 'Fruta (naranjas)',
            ingredients: [{ name: 'Naranjas', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_vie_n',
          name: 'Tostas de aguacate, huevo y pavo',
          notes: 'Tostar el pan y hacer huevos a la plancha',
          ingredients: [
            { name: 'Pan de molde', qty: '6 rebanadas', frozen: false },
            { name: 'Aguacate', qty: '2 uds', frozen: false },
            { name: 'Huevos', qty: '4 uds', frozen: false },
            { name: 'Pechuga de pavo', qty: '1 pack', frozen: false },
          ],
        },
      },
      sabado: {
        comida: {
          id: 'meal_sab_c',
          first: {
            name: 'Judías verdes salteadas con ajo y patata',
            notes: 'Cocer al punto y saltear con ajo laminado',
            ingredients: [
              { name: 'Judías verdes', qty: '300 g', frozen: false },
              { name: 'Patatas', qty: '2 uds', frozen: false },
              { name: 'Ajo', qty: '2 dientes', frozen: false },
            ],
          },
          second: {
            name: 'Albóndigas en salsa con guisantes',
            notes: 'Cocinar a fuego lento 15 min con la salsa',
            ingredients: [
              { name: 'Albóndigas caseras', qty: '16 uds', frozen: true },
              { name: 'Guisantes', qty: '200 g', frozen: true },
              { name: 'Tomate frito', qty: '1 bote', frozen: false },
              { name: 'Cebolla', qty: '1 ud', frozen: false },
            ],
          },
          dessert: {
            kind: 'yogures',
            name: 'Yogures naturales',
            ingredients: [{ name: 'Yogures naturales', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_sab_n',
          name: 'Pizza casera familiar',
          notes: 'Noche de pizza en familia',
          ingredients: [
            { name: 'Masa de pizza', qty: '2 uds', frozen: false },
            { name: 'Tomate frito', qty: '1 bote', frozen: false },
            { name: 'Mozzarella', qty: '2 uds', frozen: false },
            { name: 'Jamón cocido', qty: '1 pack', frozen: false },
          ],
        },
      },
      domingo: {
        comida: {
          id: 'meal_dom_c',
          first: {
            name: 'Ensalada mixta familiar',
            notes: 'Con tomate, cebolla tierna y aceitunas',
            ingredients: [
              { name: 'Lechuga', qty: '1 bolsa', frozen: false },
              { name: 'Tomates', qty: '3 uds', frozen: false },
              { name: 'Cebolla', qty: '1 ud', frozen: false },
            ],
          },
          second: {
            name: 'Pollo asado al limón con patatas',
            notes: 'Asar 55 min con romero y ajo',
            ingredients: [
              { name: 'Pollo troceado', qty: '1 kg', frozen: true },
              { name: 'Patatas', qty: '4 uds', frozen: false },
              { name: 'Zanahoria', qty: '2 uds', frozen: false },
              { name: 'Limón', qty: '2 uds', frozen: false },
            ],
          },
          dessert: {
            kind: 'fruta',
            name: 'Fruta de temporada',
            ingredients: [{ name: 'Manzanas', qty: '4 uds', frozen: false }],
          },
        },
        cena: {
          id: 'meal_dom_n',
          name: 'Sándwich mixto y fruta',
          notes: 'Cena relajada de domingo',
          ingredients: [
            { name: 'Pan de molde', qty: '8 rebanadas', frozen: false },
            { name: 'Jamón cocido', qty: '1 pack', frozen: false },
            { name: 'Queso en lonchas', qty: '1 pack', frozen: false },
            { name: 'Manzanas', qty: '4 uds', frozen: false },
          ],
        },
      },
  };

  return {
    version: 3,
    settings: {
      defrostTime: '20:00',
      defrostNotificationsEnabled: false,
      defrostWhatsAppPhone: '',
      defrostCallMeBotApiKey: '',
      defrostCallMeBotEnabled: false,
      defrostWhatsAppPhone2: '',
      defrostCallMeBotApiKey2: '',
      shoppingDays: ['lunes', 'jueves'],
      familySize: 4,
      listonicIncludeQuantities: true,
      autoRestockLowInventory: true,
      showListonicTools: true,
      currentWeekIndex: 0,
      autoRotateWeeks: true,
      cycleAnchorMonday: getMondayDateKey(),
    },
    // Plan mensual de 4 semanas rotativas (Semana 1..4). `menu` refleja la semana actual.
    monthlyMenus: [
      week1Menu,
      createEmptyWeekMenu(),
      createEmptyWeekMenu(),
      createEmptyWeekMenu(),
    ],
    menu: week1Menu,

    // Inventario inicial (Nevera, Congelador, Despensa)
    inventory: [
      // Nevera
      { id: 'inv_1', name: 'Zanahoria', location: 'nevera', qty: 6, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_2', name: 'Calabacín', location: 'nevera', qty: 3, unit: 'uds', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_3', name: 'Judías verdes', location: 'nevera', qty: 400, unit: 'g', status: 'disponible', lowThreshold: 150 },
      { id: 'inv_4', name: 'Huevos', location: 'nevera', qty: 12, unit: 'uds', status: 'disponible', lowThreshold: 4 },
      { id: 'inv_5', name: 'Tomates', location: 'nevera', qty: 6, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_6', name: 'Limón', location: 'nevera', qty: 3, unit: 'uds', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_7', name: 'Pimiento verde', location: 'nevera', qty: 2, unit: 'uds', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_8', name: 'Queso rallado', location: 'nevera', qty: 1, unit: 'bolsa', status: 'poco', lowThreshold: 1 },
      { id: 'inv_9', name: 'Quesitos', location: 'nevera', qty: 8, unit: 'uds', status: 'disponible', lowThreshold: 4 },
      { id: 'inv_10', name: 'Lechuga', location: 'nevera', qty: 0, unit: 'bolsa', status: 'agotado', lowThreshold: 1 },
      { id: 'inv_11', name: 'Brócoli', location: 'nevera', qty: 0, unit: 'ud', status: 'agotado', lowThreshold: 1 },
      { id: 'inv_12', name: 'Aguacate', location: 'nevera', qty: 0, unit: 'uds', status: 'agotado', lowThreshold: 1 },
      { id: 'inv_13', name: 'Mozzarella', location: 'nevera', qty: 1, unit: 'ud', status: 'poco', lowThreshold: 1 },
      { id: 'inv_14', name: 'Leche', location: 'nevera', qty: 2, unit: 'L', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_15', name: 'Yogures naturales', location: 'nevera', qty: 8, unit: 'uds', status: 'disponible', lowThreshold: 4 },
      { id: 'inv_16', name: 'Manzanas', location: 'nevera', qty: 6, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_17', name: 'Plátanos', location: 'nevera', qty: 5, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_18', name: 'Naranjas', location: 'nevera', qty: 2, unit: 'uds', status: 'poco', lowThreshold: 2 },

      // Congelador
      { id: 'inv_20', name: 'Pechuga de pollo', location: 'congelador', qty: 900, unit: 'g', status: 'disponible', lowThreshold: 300 },
      { id: 'inv_21', name: 'Lomos de merluza', location: 'congelador', qty: 6, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_22', name: 'Lomos de salmón', location: 'congelador', qty: 4, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_23', name: 'Carne picada', location: 'congelador', qty: 500, unit: 'g', status: 'disponible', lowThreshold: 250 },
      { id: 'inv_24', name: 'Contramuslos de pollo', location: 'congelador', qty: 600, unit: 'g', status: 'disponible', lowThreshold: 300 },
      { id: 'inv_25', name: 'Albóndigas caseras', location: 'congelador', qty: 18, unit: 'uds', status: 'disponible', lowThreshold: 8 },
      { id: 'inv_26', name: 'Guisantes', location: 'congelador', qty: 400, unit: 'g', status: 'disponible', lowThreshold: 150 },
      { id: 'inv_27', name: 'Pollo troceado', location: 'congelador', qty: 1, unit: 'kg', status: 'disponible', lowThreshold: 1 },

      // Despensa
      { id: 'inv_30', name: 'Caldo de pollo', location: 'despensa', qty: 0, unit: 'L', status: 'agotado', lowThreshold: 1 },
      { id: 'inv_31', name: 'Patatas', location: 'despensa', qty: 8, unit: 'uds', status: 'disponible', lowThreshold: 3 },
      { id: 'inv_32', name: 'Cebolla', location: 'despensa', qty: 5, unit: 'uds', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_33', name: 'Ajo', location: 'despensa', qty: 1, unit: 'cabeza', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_34', name: 'Aceite de oliva', location: 'despensa', qty: 1, unit: 'L', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_35', name: 'Lentejas', location: 'despensa', qty: 500, unit: 'g', status: 'disponible', lowThreshold: 200 },
      { id: 'inv_36', name: 'Arroz', location: 'despensa', qty: 1, unit: 'kg', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_37', name: 'Macarrones', location: 'despensa', qty: 500, unit: 'g', status: 'disponible', lowThreshold: 200 },
      { id: 'inv_38', name: 'Fideos', location: 'despensa', qty: 300, unit: 'g', status: 'disponible', lowThreshold: 100 },
      { id: 'inv_39', name: 'Tomate frito', location: 'despensa', qty: 1, unit: 'bote', status: 'poco', lowThreshold: 1 },
      { id: 'inv_40', name: 'Garbanzos cocidos', location: 'despensa', qty: 2, unit: 'botes', status: 'disponible', lowThreshold: 1 },
      { id: 'inv_41', name: 'Pan de molde', location: 'despensa', qty: 1, unit: 'pack', status: 'poco', lowThreshold: 1 },
      { id: 'inv_42', name: 'Atún en lata', location: 'despensa', qty: 4, unit: 'latas', status: 'disponible', lowThreshold: 2 },
      { id: 'inv_43', name: 'Papel higiénico', location: 'despensa', qty: 1, unit: 'pack', status: 'poco', lowThreshold: 1 },
      { id: 'inv_44', name: 'Detergente lavadora', location: 'despensa', qty: 1, unit: 'bote', status: 'disponible', lowThreshold: 1 },
    ],

    // Estado diario de descongelación, platos cocinados y compra manual
    defrostDoneByDate: {},
    lastDefrostNotifiedDate: null,
    lastDefrostWaSentDate: null,
    cookedLog: {},
    shoppingManualItems: [
      { id: 'shop_m1', name: 'Papel de cocina', qty: '1 pack', checked: false, location: 'despensa' },
    ],
    shoppingCheckedAuto: {},
    shoppingDismissedAuto: {},
    purchaseHistory: [],
    customRecipes: [],
    barcodeCatalog: {},
  };
}

/**
 * Catálogo base de recetas familiares en español (para "Cocinar con lo que hay" y sugerencias).
 * Preparado para ampliarse desde una API de IA en src/services/aiRecipeService.js.
 */
export const RECIPE_CATALOG = [
  {
    id: 'rec_pure_clasico',
    name: 'Puré de verduras tradicional',
    time: '30 min',
    tags: ['verduras', 'crema', 'cuchara'],
    description: 'Clásico cremoso y suave, ideal como 1º plato en comidas o cenas.',
    ingredients: [
      { name: 'Patatas', qty: '3 uds' },
      { name: 'Zanahoria', qty: '3 uds' },
      { name: 'Calabacín', qty: '2 uds' },
      { name: 'Judías verdes', qty: '250 g' },
      { name: 'Aceite de oliva', qty: '30 ml' },
    ],
  },
  {
    id: 'rec_salteado_verduras',
    name: 'Salteado de verduras al wok con soja y sésamo',
    time: '20 min',
    tags: ['verduras', 'rapido', 'sarten'],
    description: 'Corta las verduras en bastones finos y saltéalas a fuego vivo para que queden crujientes.',
    ingredients: [
      { name: 'Zanahoria', qty: '2 uds' },
      { name: 'Calabacín', qty: '1 ud' },
      { name: 'Judías verdes', qty: '200 g' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Aceite de oliva', qty: '20 ml' },
    ],
  },
  {
    id: 'rec_tortilla_verduras',
    name: 'Tortilla jugosa de verduras de la huerta',
    time: '25 min',
    tags: ['verduras', 'huevos', 'cena'],
    description: 'Rehoga patata, calabacín, zanahoria y judías picadas y cuaja con huevos batidos.',
    ingredients: [
      { name: 'Huevos', qty: '5 uds' },
      { name: 'Patatas', qty: '2 uds' },
      { name: 'Calabacín', qty: '1 ud' },
      { name: 'Zanahoria', qty: '1 ud' },
      { name: 'Judías verdes', qty: '150 g' },
      { name: 'Cebolla', qty: '1 ud' },
    ],
  },
  {
    id: 'rec_crema_especiada',
    name: 'Crema especiada de verduras al curry suave',
    time: '30 min',
    tags: ['verduras', 'crema', 'especias'],
    description: 'Rehoga primero las verduras con cebolla y una cucharadita de curry o comino antes de cocer y triturar.',
    ingredients: [
      { name: 'Patatas', qty: '2 uds' },
      { name: 'Zanahoria', qty: '3 uds' },
      { name: 'Calabacín', qty: '2 uds' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Aceite de oliva', qty: '30 ml' },
    ],
  },
  {
    id: 'rec_verduras_asadas',
    name: 'Bandeja de verduras asadas con hierbas y huevo',
    time: '35 min',
    tags: ['verduras', 'horno'],
    description: 'Asa patata, zanahoria, calabacín y judías con pimentón, ajo y romero; corona con huevos al horno.',
    ingredients: [
      { name: 'Patatas', qty: '3 uds' },
      { name: 'Zanahoria', qty: '2 uds' },
      { name: 'Calabacín', qty: '1 ud' },
      { name: 'Judías verdes', qty: '200 g' },
      { name: 'Huevos', qty: '4 uds' },
      { name: 'Ajo', qty: '2 dientes' },
    ],
  },
  {
    id: 'rec_tortitas_verdura',
    name: 'Tortitas crujientes de verdura y queso',
    time: '25 min',
    tags: ['verduras', 'ninos', 'cena'],
    description: 'Ralla calabacín, zanahoria y patata, escurre bien y mezcla con huevo y queso para dorar en sartén.',
    ingredients: [
      { name: 'Calabacín', qty: '2 uds' },
      { name: 'Zanahoria', qty: '2 uds' },
      { name: 'Patatas', qty: '1 ud' },
      { name: 'Huevos', qty: '2 uds' },
      { name: 'Queso rallado', qty: '1 bolsa' },
    ],
  },
  {
    id: 'rec_pisto_huevos',
    name: 'Pisto manchego con huevos rotos',
    time: '30 min',
    tags: ['verduras', 'sarten', 'tradicional'],
    description: 'Sofrito lento de calabacín, pimiento, cebolla y tomate coronado con huevos.',
    ingredients: [
      { name: 'Calabacín', qty: '2 uds' },
      { name: 'Pimiento verde', qty: '2 uds' },
      { name: 'Tomates', qty: '4 uds' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Huevos', qty: '4 uds' },
      { name: 'Aceite de oliva', qty: '30 ml' },
    ],
  },
  {
    id: 'rec_tortilla_patata',
    name: 'Tortilla española de patata y cebolla',
    time: '30 min',
    tags: ['huevos', 'tradicional', 'cena'],
    description: 'El clásico imbatible con ingredientes de despensa y nevera.',
    ingredients: [
      { name: 'Patatas', qty: '4 uds' },
      { name: 'Huevos', qty: '6 uds' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Aceite de oliva', qty: '50 ml' },
    ],
  },
  {
    id: 'rec_pollo_limon_arroz',
    name: 'Pollo salteado al limón con arroz blanco',
    time: '25 min',
    tags: ['pollo', 'arroz', 'rapido'],
    description: 'Tiras de pechuga doradas con ajo y zumo de limón sobre arroz suelto.',
    ingredients: [
      { name: 'Pechuga de pollo', qty: '400 g', frozen: true },
      { name: 'Arroz', qty: '300 g' },
      { name: 'Limón', qty: '1 ud' },
      { name: 'Ajo', qty: '2 dientes' },
      { name: 'Aceite de oliva', qty: '20 ml' },
    ],
  },
  {
    id: 'rec_arroz_cubana',
    name: 'Arroz a la cubana con tomate y huevo',
    time: '20 min',
    tags: ['arroz', 'huevos', 'rapido'],
    description: 'Solución exprés que encanta a toda la familia con básicos de despensa.',
    ingredients: [
      { name: 'Arroz', qty: '350 g' },
      { name: 'Huevos', qty: '4 uds' },
      { name: 'Tomate frito', qty: '1 bote' },
      { name: 'Ajo', qty: '2 dientes' },
    ],
  },
  {
    id: 'rec_garbanzos_atun',
    name: 'Ensalada templada de garbanzos, atún y tomate',
    time: '15 min',
    tags: ['legumbres', 'rapido', 'saludable'],
    description: 'Sin encender apenas fuego: garbanzos escurridos con atún, tomate, cebolla, pimiento y limón.',
    ingredients: [
      { name: 'Garbanzos cocidos', qty: '2 botes' },
      { name: 'Atún en lata', qty: '2 latas' },
      { name: 'Tomates', qty: '3 uds' },
      { name: 'Pimiento verde', qty: '1 ud' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Limón', qty: '1 ud' },
    ],
  },
  {
    id: 'rec_macarrones_atun',
    name: 'Macarrones gratinados con atún y tomate',
    time: '25 min',
    tags: ['pasta', 'ninos', 'rapido'],
    description: 'Pasta con sofrito rápido de cebolla, tomate y atún, gratinada con queso.',
    ingredients: [
      { name: 'Macarrones', qty: '400 g' },
      { name: 'Atún en lata', qty: '3 latas' },
      { name: 'Tomate frito', qty: '1 bote' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Queso rallado', qty: '1 bolsa' },
    ],
  },
  {
    id: 'rec_lentejas_arroz',
    name: 'Lentejas con arroz y verduras',
    time: '40 min',
    tags: ['legumbres', 'cuchara'],
    description: 'Proteína vegetal completa guisada con zanahoria, patata y pimiento.',
    ingredients: [
      { name: 'Lentejas', qty: '300 g' },
      { name: 'Arroz', qty: '100 g' },
      { name: 'Zanahoria', qty: '2 uds' },
      { name: 'Patatas', qty: '2 uds' },
      { name: 'Pimiento verde', qty: '1 ud' },
      { name: 'Cebolla', qty: '1 ud' },
    ],
  },
  {
    id: 'rec_merluza_salsa_verde',
    name: 'Merluza en salsa verde con guisantes',
    time: '25 min',
    tags: ['pescado', 'tradicional'],
    description: 'Lomos tiernos en cazuela con ajo, cebolla, guisantes y perejil.',
    ingredients: [
      { name: 'Lomos de merluza', qty: '4 uds', frozen: true },
      { name: 'Guisantes', qty: '200 g', frozen: true },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Ajo', qty: '2 dientes' },
      { name: 'Aceite de oliva', qty: '30 ml' },
    ],
  },
  {
    id: 'rec_guisantes_jamon_huevo',
    name: 'Guisantes salteados con cebolla y huevo poché',
    time: '20 min',
    tags: ['verduras', 'huevos', 'cena'],
    description: 'Cena ligera de sartén con guisantes dulces y yema cremosa.',
    ingredients: [
      { name: 'Guisantes', qty: '400 g', frozen: true },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Huevos', qty: '4 uds' },
      { name: 'Ajo', qty: '1 diente' },
    ],
  },
  {
    id: 'rec_salmon_horno_patata',
    name: 'Salmón papillote al limón con calabacín y patata',
    time: '25 min',
    tags: ['pescado', 'horno', 'saludable'],
    description: 'Todo envuelto en papel de horno: jugoso y sin ensuciar cazuelas.',
    ingredients: [
      { name: 'Lomos de salmón', qty: '4 uds', frozen: true },
      { name: 'Calabacín', qty: '1 ud' },
      { name: 'Patatas', qty: '2 uds' },
      { name: 'Limón', qty: '1 ud' },
      { name: 'Aceite de oliva', qty: '20 ml' },
    ],
  },
  {
    id: 'rec_arroz_tres_delicias',
    name: 'Arroz salteado con tortilla, zanahoria y guisantes',
    time: '20 min',
    tags: ['arroz', 'rapido', 'ninos'],
    description: 'Estilo arroz tres delicias casero aprovechando verduras y huevos.',
    ingredients: [
      { name: 'Arroz', qty: '350 g' },
      { name: 'Zanahoria', qty: '2 uds' },
      { name: 'Guisantes', qty: '150 g', frozen: true },
      { name: 'Huevos', qty: '3 uds' },
      { name: 'Cebolla', qty: '1 ud' },
    ],
  },
  {
    id: 'rec_patatas_guisadas_pollo',
    name: 'Patatas guisadas con pollo y zanahoria',
    time: '40 min',
    tags: ['pollo', 'cuchara', 'tradicional'],
    description: 'Guiso reconfortante de olla única con salsa ligada por la patata chascada.',
    ingredients: [
      { name: 'Contramuslos de pollo', qty: '500 g', frozen: true },
      { name: 'Patatas', qty: '4 uds' },
      { name: 'Zanahoria', qty: '2 uds' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Pimiento verde', qty: '1 ud' },
      { name: 'Ajo', qty: '2 dientes' },
    ],
  },
  {
    id: 'rec_garbanzos_espinacas_huevo',
    name: 'Potaje rápido de garbanzos con tomate y huevo cocido',
    time: '25 min',
    tags: ['legumbres', 'cuchara', 'rapido'],
    description: 'Guiso exprés con garbanzos de bote, sofrito de cebolla, pimiento y huevo.',
    ingredients: [
      { name: 'Garbanzos cocidos', qty: '2 botes' },
      { name: 'Tomates', qty: '3 uds' },
      { name: 'Cebolla', qty: '1 ud' },
      { name: 'Pimiento verde', qty: '1 ud' },
      { name: 'Huevos', qty: '4 uds' },
    ],
  },
  {
    id: 'rec_fajitas_pollo',
    name: 'Salteado estilo fajita de pollo, pimiento y cebolla',
    time: '20 min',
    tags: ['pollo', 'rapido', 'cena'],
    description: 'Tiras especiadas con pimentón y comino; sirve en pan o con arroz.',
    ingredients: [
      { name: 'Pechuga de pollo', qty: '450 g', frozen: true },
      { name: 'Pimiento verde', qty: '2 uds' },
      { name: 'Cebolla', qty: '2 uds' },
      { name: 'Tomates', qty: '2 uds' },
      { name: 'Limón', qty: '1 ud' },
    ],
  },
];
