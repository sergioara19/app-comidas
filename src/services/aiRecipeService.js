/**
 * Adaptador modular para conectar en el futuro una API de IA (Gemini / OpenAI)
 * y generar recetas infinitas y variaciones personalizadas.
 *
 * Mientras no haya clave configurada, el motor local (recipeEngine.js)
 * responde instantáneamente 100% offline.
 */
export const aiRecipeService = {
  isConfigured() {
    return false;
  },

  async generateInfiniteIdeas({ ingredients = [], dishName = '', familySize = 4 } = {}) {
    throw new Error(
      `Proveedor de IA no conectado todavía. Ingredientes recibidos (${ingredients.length}) para "${dishName}" (${familySize} personas).`
    );
  },
};
