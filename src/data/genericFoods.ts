// Base de alimentos genéricos (valores aproximados por 100 g, basados en tablas tipo USDA).
// Funciona sin conexión. Los valores varían según marca, cocción y variedad: son una referencia, no un dato exacto.

export interface GenericFood {
  id: string
  name: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  /** Porción habitual en gramos. */
  portionG?: number
  portionLabel?: string
  /** Otros nombres con los que se busca (regionalismos). */
  aliases?: string
}

/** [nombre, kcal, proteína, carbos, grasa, porciónG?, etiqueta?, alias?] por 100 g. */
type Row = readonly [string, number, number, number, number, number?, string?, string?]

const ROWS: readonly Row[] = [
  // --- Cereales, tubérculos y derivados ---
  ['Arroz blanco cocido', 130, 2.7, 28.2, 0.3, 150, '1 taza', 'arroz'],
  ['Arroz blanco crudo', 365, 7.1, 80, 0.7, 50, '1/4 de taza', 'arroz'],
  ['Arroz integral cocido', 123, 2.7, 25.6, 1, 150, '1 taza', 'arroz'],
  ['Pasta cocida', 158, 5.8, 30.9, 0.9, 140, '1 taza', 'fideos espagueti tallarines macarrones'],
  ['Pasta cruda', 371, 13, 74.7, 1.5, 80, '1 porción', 'fideos espagueti tallarines macarrones'],
  ['Avena en hojuelas', 379, 13.2, 67.7, 6.5, 40, '1/2 taza', 'avena oatmeal'],
  ['Quinoa cocida', 120, 4.4, 21.3, 1.9, 150, '1 taza', 'quinua'],
  ['Cuscús cocido', 112, 3.8, 23.2, 0.2, 150, '1 taza'],
  ['Pan blanco', 265, 9, 49, 3.2, 30, '1 rebanada', 'pan de molde'],
  ['Pan integral', 252, 12.5, 42.7, 3.5, 30, '1 rebanada', 'pan de molde'],
  ['Pan francés', 289, 9.5, 55.7, 3, 50, '1 pan pequeño', 'baguette bolillo'],
  ['Tortilla de maíz', 218, 5.7, 44.6, 2.9, 26, '1 tortilla'],
  ['Tortilla de trigo', 310, 8.2, 51, 8, 45, '1 tortilla', 'wrap'],
  ['Cereal de maíz (corn flakes)', 357, 7.5, 84, 0.4, 30, '1 porción', 'cereal hojuelas'],
  ['Papa cocida', 87, 1.9, 20.1, 0.1, 150, '1 papa mediana', 'patata'],
  ['Papa cruda', 77, 2, 17.5, 0.1, 150, '1 papa mediana', 'patata'],
  ['Papas fritas', 312, 3.4, 41, 15, 100, '1 porción', 'patatas fritas'],
  ['Camote cocido', 90, 2, 20.7, 0.2, 130, '1 mediano', 'batata boniato'],
  ['Yuca cocida', 160, 1.4, 38, 0.3, 100, '1 trozo', 'mandioca casava'],
  ['Choclo cocido', 96, 3.4, 21, 1.5, 150, '1 mazorca', 'maíz elote'],
  ['Plátano macho crudo', 122, 1.3, 31.9, 0.4, 150, '1 trozo', 'platano verde maduro'],

  // --- Legumbres ---
  ['Frijoles negros cocidos', 132, 8.9, 23.7, 0.5, 130, '1/2 taza', 'frijol poroto caraota'],
  ['Frijoles rojos cocidos', 143, 9, 26.2, 0.7, 130, '1/2 taza', 'frijol poroto pintos'],
  ['Lentejas cocidas', 116, 9, 20.1, 0.4, 150, '1 taza'],
  ['Garbanzos cocidos', 164, 8.9, 27.4, 2.6, 130, '1/2 taza'],
  ['Tofu firme', 144, 17.3, 2.8, 8.7, 100, '1 porción'],

  // --- Carnes y embutidos ---
  ['Pechuga de pollo cocida', 165, 31, 0, 3.6, 120, '1 filete', 'pollo'],
  ['Pechuga de pollo cruda', 120, 22.5, 0, 2.6, 150, '1 filete', 'pollo'],
  ['Muslo de pollo cocido (sin piel)', 209, 26, 0, 10.9, 100, '1 muslo', 'pollo'],
  ['Carne molida de res magra cocida (90/10)', 217, 26.1, 0, 11.7, 100, '1 porción', 'carne res'],
  ['Carne molida de res cocida (80/20)', 254, 25.9, 0, 15.4, 100, '1 porción', 'carne res'],
  ['Bistec de res magro cocido', 185, 29, 0, 7, 120, '1 bistec', 'carne res lomo filete'],
  ['Lomo de cerdo cocido', 143, 26.2, 0, 3.5, 100, '1 porción', 'cerdo puerco'],
  ['Pechuga de pavo cocida', 135, 30, 0, 0.7, 100, '1 porción', 'pavo'],
  ['Jamón cocido', 145, 21, 1.5, 5.5, 30, '2 lonchas'],
  ['Tocino frito', 541, 37, 1.4, 42, 16, '2 tiras', 'bacon panceta'],

  // --- Pescados y mariscos ---
  ['Atún en agua (lata, escurrido)', 116, 25.5, 0, 0.8, 100, '1 lata pequeña', 'atun'],
  ['Atún en aceite (lata, escurrido)', 198, 29, 0, 8.2, 100, '1 lata pequeña', 'atun'],
  ['Salmón cocido', 206, 22.1, 0, 12.4, 120, '1 filete'],
  ['Tilapia cocida', 128, 26.2, 0, 2.7, 120, '1 filete', 'pescado'],
  ['Merluza / bacalao cocido', 105, 22.8, 0, 0.9, 120, '1 filete', 'pescado'],
  ['Camarones cocidos', 99, 24, 0.2, 0.3, 100, '1 porción', 'gambas langostinos'],
  ['Sardinas en lata', 208, 24.6, 0, 11.5, 90, '1 lata'],

  // --- Huevos y lácteos ---
  ['Huevo entero crudo', 143, 12.6, 0.7, 9.5, 50, '1 huevo', 'huevos'],
  ['Huevo cocido (duro)', 155, 12.6, 1.1, 10.6, 50, '1 huevo', 'huevos'],
  ['Huevo frito', 196, 13.6, 0.8, 15, 46, '1 huevo', 'huevos'],
  ['Clara de huevo', 52, 10.9, 0.7, 0.2, 33, '1 clara', 'huevos'],
  ['Leche entera', 61, 3.2, 4.8, 3.3, 244, '1 taza'],
  ['Leche descremada', 34, 3.4, 5, 0.1, 244, '1 taza'],
  ['Yogur natural entero', 61, 3.5, 4.7, 3.3, 170, '1 pote', 'yogurt'],
  ['Yogur griego natural 0%', 59, 10.2, 3.6, 0.4, 170, '1 pote', 'yogurt'],
  ['Yogur griego natural entero', 97, 9, 3.9, 5, 170, '1 pote', 'yogurt'],
  ['Queso fresco', 299, 18.1, 3.8, 23.8, 30, '1 rebanada'],
  ['Queso mozzarella', 300, 22.2, 2.2, 22.4, 30, '1 porción'],
  ['Queso cheddar', 403, 24.9, 1.3, 33.1, 30, '1 loncha'],
  ['Queso cottage', 98, 11.1, 3.4, 4.3, 110, '1/2 taza', 'requesón'],
  ['Mantequilla', 717, 0.9, 0.1, 81, 10, '1 cucharadita', 'manteca'],
  ['Crema de leche', 340, 2.8, 2.8, 36.1, 15, '1 cucharada', 'nata'],
  ['Helado de vainilla', 207, 3.5, 23.6, 11, 66, '1 bola'],

  // --- Grasas, frutos secos y dulces ---
  ['Aceite de oliva', 884, 0, 0, 100, 14, '1 cucharada', 'aceite'],
  ['Aguacate', 160, 2, 8.5, 14.7, 100, '1/2 aguacate', 'palta'],
  ['Almendras', 579, 21.2, 21.6, 49.9, 28, '1 puñado'],
  ['Maní', 567, 25.8, 16.1, 49.2, 28, '1 puñado', 'cacahuate cacahuete'],
  ['Nueces', 654, 15.2, 13.7, 65.2, 28, '1 puñado'],
  ['Mantequilla de maní', 588, 25.1, 20, 50.4, 16, '1 cucharada', 'crema de cacahuate'],
  ['Semillas de chía', 486, 16.5, 42.1, 30.7, 12, '1 cucharada'],
  ['Chocolate negro (70-85%)', 598, 7.8, 45.9, 42.6, 20, '2 cuadritos'],
  ['Chocolate con leche', 535, 7.7, 59.4, 29.7, 20, '2 cuadritos'],
  ['Miel', 304, 0.3, 82.4, 0, 21, '1 cucharada'],
  ['Azúcar', 387, 0, 100, 0, 4, '1 cucharadita'],
  ['Mayonesa', 680, 1, 0.6, 75, 15, '1 cucharada'],
  ['Salsa de tomate (ketchup)', 101, 1, 27, 0.1, 17, '1 cucharada', 'catsup'],

  // --- Frutas ---
  ['Banano', 89, 1.1, 22.8, 0.3, 118, '1 mediano', 'plátano platano banana cambur guineo'],
  ['Manzana', 52, 0.3, 13.8, 0.2, 180, '1 mediana'],
  ['Naranja', 47, 0.9, 11.8, 0.1, 130, '1 mediana'],
  ['Mandarina', 53, 0.8, 13.3, 0.3, 90, '1 mediana'],
  ['Fresas', 32, 0.7, 7.7, 0.3, 150, '1 taza', 'frutilla'],
  ['Uvas', 69, 0.7, 18.1, 0.2, 150, '1 taza'],
  ['Piña', 50, 0.5, 13.1, 0.1, 165, '1 taza', 'ananá'],
  ['Mango', 60, 0.8, 15, 0.4, 165, '1 taza'],
  ['Papaya', 43, 0.5, 10.8, 0.3, 140, '1 taza', 'lechosa fruta bomba'],
  ['Sandía', 30, 0.6, 7.6, 0.2, 280, '1 tajada', 'patilla'],
  ['Melón', 34, 0.8, 8.2, 0.2, 160, '1 taza', 'cantaloupe'],
  ['Pera', 57, 0.4, 15.2, 0.1, 180, '1 mediana'],
  ['Durazno', 39, 0.9, 9.5, 0.3, 150, '1 mediano', 'melocotón'],
  ['Kiwi', 61, 1.1, 14.7, 0.5, 70, '1 unidad'],
  ['Arándanos', 57, 0.7, 14.5, 0.3, 75, '1/2 taza', 'blueberries'],
  ['Guayaba', 68, 2.6, 14.3, 1, 55, '1 unidad'],
  ['Limón', 29, 1.1, 9.3, 0.3, 60, '1 unidad', 'lima'],

  // --- Verduras ---
  ['Brócoli cocido', 35, 2.4, 7.2, 0.4, 90, '1/2 taza', 'brocoli'],
  ['Brócoli crudo', 34, 2.8, 6.6, 0.4, 90, '1 taza', 'brocoli'],
  ['Zanahoria', 41, 0.9, 9.6, 0.2, 60, '1 unidad'],
  ['Tomate', 18, 0.9, 3.9, 0.2, 120, '1 mediano', 'jitomate'],
  ['Cebolla', 40, 1.1, 9.3, 0.1, 110, '1 mediana'],
  ['Lechuga', 15, 1.4, 2.9, 0.2, 50, '1 taza'],
  ['Espinaca cruda', 23, 2.9, 3.6, 0.4, 30, '1 taza'],
  ['Pepino', 15, 0.7, 3.6, 0.1, 100, '1/2 unidad'],
  ['Pimiento / pimentón', 31, 1, 6, 0.3, 120, '1 mediano', 'morrón ají dulce'],
  ['Zapallo / calabaza', 26, 1, 6.5, 0.1, 100, '1 porción', 'ahuyama auyama'],
  ['Coliflor', 25, 1.9, 5, 0.3, 100, '1 taza'],
  ['Champiñones', 22, 3.1, 3.3, 0.3, 70, '1 taza', 'hongos setas'],
  ['Calabacín (zucchini)', 17, 1.2, 3.1, 0.3, 200, '1 mediano', 'zapallito'],
  ['Ejotes cocidos', 35, 1.9, 7.9, 0.3, 100, '1 taza', 'judías verdes habichuelas vainitas'],
  ['Remolacha cocida', 44, 1.7, 10, 0.2, 100, '1 porción', 'betabel betarraga'],
  ['Espárragos', 20, 2.2, 3.9, 0.1, 100, '5 unidades'],
  ['Ajo', 149, 6.4, 33, 0.5, 3, '1 diente'],

  // --- Bebidas ---
  ['Leche de almendras sin azúcar', 15, 0.6, 0.3, 1.2, 244, '1 taza'],
  ['Leche de soya sin azúcar', 33, 2.9, 1.7, 1.6, 244, '1 taza', 'soja'],
  ['Jugo de naranja', 45, 0.7, 10.4, 0.2, 248, '1 vaso'],
  ['Gaseosa de cola', 42, 0, 10.6, 0, 355, '1 lata', 'refresco soda'],
  ['Cerveza', 43, 0.5, 3.6, 0, 355, '1 lata'],
  ['Vino tinto', 85, 0.1, 2.6, 0, 150, '1 copa'],
  ['Café negro (sin azúcar)', 1, 0.1, 0, 0, 240, '1 taza', 'cafe'],
  ['Proteína whey en polvo (aprox.)', 400, 80, 8, 6, 30, '1 scoop', 'suplemento batido suero whey'],

  // --- Suplementos y fitness ---
  ['Suero de leche aislado (whey isolate)', 370, 90, 2, 1, 30, '1 scoop', 'suero whey proteina suplemento batido isolate'],
  ['Caseína en polvo', 360, 78, 6, 2, 33, '1 scoop', 'caseina proteina suplemento'],
  ['Proteína vegetal en polvo', 380, 75, 8, 6, 30, '1 scoop', 'proteina soya arveja suplemento'],
  ['Creatina monohidrato', 0, 0, 0, 0, 5, '1 cucharadita', 'suplemento'],
  ['BCAA / aminoácidos en polvo', 0, 0, 0, 0, 7, '1 scoop', 'suplemento'],
  ['Ganador de masa (mass gainer)', 380, 20, 70, 4, 100, '1 porción', 'gainer suplemento batido'],
  ['Barra de proteína (aprox.)', 370, 33, 35, 10, 60, '1 barra', 'barrita suplemento snack'],
  ['Pre-entreno (sin calorías)', 0, 0, 0, 0, 10, '1 scoop', 'preentreno suplemento'],

  // --- Colombia y el Caribe (aproximados: varían mucho según la receta y el tamaño; si tienes la etiqueta, usa la etiqueta) ---
  ['Arepa de huevo (frita)', 270, 7, 27, 15, 110, '1 arepa', 'arepa huevo costeña costena empanada de huevo frito'],
  ['Arepa de maíz (asada)', 190, 4, 38, 2, 80, '1 arepa', 'arepa blanca'],
  ['Arepa con queso', 260, 9, 30, 11, 100, '1 arepa', 'arepa queso'],
  ['Carimañola (frita)', 260, 8, 27, 13, 100, '1 carimañola', 'carimanola yuca carne frito'],
  ['Empanada de carne (frita)', 290, 8, 28, 16, 90, '1 empanada', 'empanada colombiana frito'],
  ['Patacón (plátano verde frito)', 240, 1.8, 38, 10, 80, '1 patacón', 'patacon tostón toston platano verde frito'],
  ['Plátano maduro frito', 230, 1.3, 38, 9, 80, '3 tajadas', 'platano maduro tajadas frito'],
  ['Yuca frita', 280, 1.5, 40, 13, 100, '1 porción', 'yuca frito'],
  ['Bollo limpio (de maíz)', 190, 3.5, 40, 1.5, 150, '1 bollo', 'bollo costeño costeno mazorca'],
  ['Enyucado', 300, 5, 42, 12, 100, '1 trozo', 'enyucado yuca coco queso'],
  ['Arroz con coco', 180, 3, 30, 5, 150, '1 porción', 'arroz de coco titoté titote'],
  ['Queso costeño', 300, 19, 2, 24, 30, '1 trozo', 'queso salado costeno'],
  ['Suero costeño (aprox., revisa la etiqueta)', 190, 3, 4, 18, 30, '1 cucharada', 'suero costeno crema agria colechera klarens alqueria'],
  ['Kumis', 65, 3, 7, 2.5, 200, '1 vaso', 'kumis alqueria klarens yogurt'],
  ['Arequipe', 315, 7, 55, 7, 20, '1 cucharada', 'dulce de leche'],
  ['Chicharrón de cerdo', 545, 61, 0, 31, 30, '1 porción', 'chicharron'],
  ['Butifarra soledeña', 300, 14, 3, 26, 50, '1 butifarra', 'butifarra soledeña soledena'],
  ['Mojarra frita', 210, 22, 3, 12, 250, '1 mojarra', 'pescado frito tilapia'],

  // --- Comida preparada ---
  ['Pizza de queso', 266, 11.4, 33.3, 9.7, 107, '1 porción'],
]

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export const GENERIC_FOODS: readonly GenericFood[] = ROWS.map(
  ([name, kcal, protein, carbs, fat, portionG, portionLabel, aliases]) => ({
    id: `gen-${slug(name)}`,
    name,
    kcal,
    protein,
    carbs,
    fat,
    portionG,
    portionLabel,
    aliases,
  }),
)
