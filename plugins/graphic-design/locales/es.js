// Los textos del plugin graphic-design (español), bajo plugins.graphic-design.
export default {
  persona: { title: 'Diseñadora gráfica', topic: 'Imágenes con la herramienta que elijas' },
  settings: { hint: 'Con qué hace las imágenes. Su skill dice cómo escribir el brief de arte; esta herramienta, con qué. La oficina escribe cómo usarla en las carpetas de sus departamentos (tools/graphic-design.md), con el servidor MCP y los permisos que necesita; nunca la corre ella.' },
  balance: {
    title: 'Saldo de su herramienta', label: 'Saldo', read: 'Ver saldo', reread: 'Volver a leerlo', reading: 'Está leyendo el saldo…', unread: 'Todavía no leyó el saldo de su herramienta.',
    credits: '{n} créditos', at: 'leído a las {at}', none: 'Su agente no trajo el saldo (la herramienta no lo informa).', noTool: 'Todavía no tiene herramienta de imágenes.',
    brief: 'Usa la skill graphic-design: lee el saldo de tu herramienta de imágenes (tools/graphic-design.md), sin generar ninguna imagen ni gastar nada: no hace falta preguntar. Higgsfield: su herramienta balance; Antigravity: `agy usage`; una que no lo informa: dilo. Entrégalo con deliver_work, con data: { credits: <número o null>, plan: "<su plan>", note: "<lo demás, en una línea>" }.',
  },
  gallery: {
    title: 'Galería de prompts', hint: 'Los prompts que guardas para un tipo de imagen. Va en tools/graphic-design.md: cuando un encargo nombra uno («su nombre») o pide ese tipo de imagen, parte de él (su estilo y su diseño), rellena sus partes [ENTRE CORCHETES] con el contenido y dice cuál usó. Es de todos sus personajes.',
    empty: 'Todavía no hay prompts guardados.', name: 'Nombre', namePh: 'Su nombre (infografía artículo técnico)', text: 'Prompt', textPh: 'El prompt entero, con sus partes [ENTRE CORCHETES] para el contenido',
    save: 'Guardar prompt', update: 'Guardar cambios', cancel: 'Cancelar', edit: 'Editar', remove: 'Quitar', removeAsk: '¿Quitar el prompt «{name}» de la galería?',
    saved: 'Prompt «{name}» guardado', removed: 'Prompt «{name}» quitado',
    err: { name: 'Ponle un nombre (letras o números).', text: 'Escribe el prompt (hasta {n} caracteres).', taken: 'Ya hay un prompt llamado «{name}».', full: 'La galería ya tiene {n} prompts: quita uno antes.', unknown: 'Ese prompt ya no está.' },
  },
  presets: { antigravity: 'Antigravity · Nano Banana (CLI)', 'higgsfield-claude': 'Higgsfield (el conector de tu cuenta de Claude)', higgsfield: 'Higgsfield (MCP, con tu cuenta)', comfyui: 'ComfyUI en esta máquina (REST)', openai: 'OpenAI Images (REST)', gemini: 'Gemini · Nano Banana (REST)' },
};
